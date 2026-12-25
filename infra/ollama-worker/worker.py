"""Front door for the Runpod load balancer, on PORT (8000 by default).

GET /ping is the load balancer's health check: 204 ("initializing") until the model is loaded into
GPU memory, then 200. Preloading starts immediately on container boot (waiting for Ollama to bind
in a tight loop instead of waiting for the first /ping), so a cold worker reaches 200 as quickly as
possible and only takes traffic once a roll can be answered at full speed. Every other path is
passed to Ollama on 127.0.0.1:11434 as is; replies are buffered, which suits the edge functions'
non-streaming /api/chat calls.
"""

import json
import os
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

OLLAMA = os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434")
MODEL = os.environ.get("MODEL", "borg-llama")
OLLAMA_POLL_INTERVAL = 0.1
LOAD_RETRY_INTERVAL = 0.5

loading = threading.Lock()
warmed = threading.Event()
last_health = [None]

# Priority guard so low-priority passive Studio generation never queues in front of member rolls
# (OLLAMA_NUM_PARALLEL=1). Requests omitting X-Priority default to "high".
priority_lock = threading.Lock()
active_high = 0
active_low = 0


def reset_priority_state():
    global active_high, active_low
    with priority_lock:
        active_high = 0
        active_low = 0


def acquire_priority_slot(priority):
    """Returns True if this request may proceed to Ollama, False if a low-priority job must yield."""
    global active_high, active_low
    with priority_lock:
        if priority == "low":
            if active_high > 0 or active_low > 0:
                return False
            active_low += 1
            return True
        active_high += 1
        return True


def release_priority_slot(priority):
    global active_high, active_low
    with priority_lock:
        if priority == "low":
            active_low = max(0, active_low - 1)
        else:
            active_high = max(0, active_high - 1)


def log(message):
    print(f"worker.py: {message}", flush=True)


def ollama_ready():
    try:
        with urllib.request.urlopen(f"{OLLAMA}/api/version", timeout=1) as reply:
            return reply.status == 200
    except OSError:
        return False


def model_loaded():
    try:
        with urllib.request.urlopen(f"{OLLAMA}/api/ps", timeout=2) as reply:
            names = [m.get("name", "") for m in json.load(reply).get("models", [])]
    except (OSError, ValueError):
        return False
    return any(name.split(":")[0] == MODEL.split(":")[0] for name in names)


def warmup_model():
    # keep_alive -1: stay in GPU memory for the worker's whole life; Runpod stops idle workers.
    body = json.dumps({"model": MODEL, "keep_alive": -1}).encode()
    try:
        boot_started = time.time()
        while not ollama_ready():
            time.sleep(OLLAMA_POLL_INTERVAL)
        log(f"ollama ready in {time.time() - boot_started:.1f} s; loading {MODEL}")

        while not warmed.is_set():
            started = time.time()
            request = urllib.request.Request(
                f"{OLLAMA}/api/generate", body, {"Content-Type": "application/json"}
            )
            try:
                urllib.request.urlopen(request, timeout=600).read()
                warmed.set()
                log(f"loaded {MODEL} in {time.time() - started:.1f} s")
                return
            except urllib.error.HTTPError as error:
                log(f"load failed ({error.code}): {error.read()[:300]!r}")
            except OSError as error:
                log(f"load failed: {error}")
            time.sleep(LOAD_RETRY_INTERVAL)
    finally:
        loading.release()


def start_warmup():
    if not warmed.is_set() and loading.acquire(blocking=False):
        threading.Thread(target=warmup_model, daemon=True).start()


def read_request_body(headers, rfile):
    if "chunked" in (headers.get("Transfer-Encoding") or "").lower():
        chunks = []
        while True:
            size_line = rfile.readline().split(b";", 1)[0].strip()
            if not size_line:
                break
            size = int(size_line, 16)
            if size == 0:
                while rfile.readline() not in (b"\r\n", b"\n", b""):
                    pass
                break
            chunks.append(rfile.read(size))
            rfile.readline()
        return b"".join(chunks)
    length = int(headers.get("Content-Length") or 0)
    return rfile.read(length) if length else None


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *args):
        pass  # The load balancer checks every second; ping() and forward() log what matters.

    def do_GET(self):
        if self.path == "/ping":
            self.ping()
        else:
            self.forward()

    def do_POST(self):
        self.forward()

    def do_DELETE(self):
        self.forward()

    def ping(self):
        # Return 204 immediately while initial preload is running so health checks never block on
        # /api/ps during startup; once warmed, verify Ollama still has the model loaded.
        healthy = warmed.is_set() and model_loaded()
        if healthy != last_health[0]:
            log(f"health check from {self.client_address[0]}: {'200 ready' if healthy else '204 initializing'}")
            last_health[0] = healthy
        if healthy:
            self.reply(200, b'{"status":"ready"}')
            return
        if warmed.is_set():
            warmed.clear()
        start_warmup()
        self.reply(204, b"")

    def forward(self):
        started = time.time()
        body = read_request_body(self.headers, self.rfile)
        raw_priority = (self.headers.get("X-Priority") or "high").strip().lower()
        priority = "low" if raw_priority == "low" else "high"
        if not acquire_priority_slot(priority):
            log(f"{self.command} {self.path} [low] -> 429 yielded (worker busy)")
            self.reply(
                429,
                b'{"error":"Worker busy with higher-priority traffic.","yielded":true}',
                extra_headers={"X-Yielded": "1"},
            )
            return

        headers = {"Content-Type": self.headers.get("Content-Type", "application/json")}
        request = urllib.request.Request(OLLAMA + self.path, body, headers, method=self.command)
        try:
            try:
                with urllib.request.urlopen(request, timeout=600) as reply:
                    status = reply.status
                    self.reply(status, reply.read(), reply.headers.get("Content-Type"))
            except urllib.error.HTTPError as error:
                status = error.code
                self.reply(status, error.read(), error.headers.get("Content-Type"))
            except OSError as error:
                status = 502
                self.reply(status, json.dumps({"error": f"Ollama unreachable: {error}"}).encode())
        finally:
            release_priority_slot(priority)
        log(f"{self.command} {self.path} [{priority}] -> {status} in {time.time() - started:.2f} s")

    def reply(self, status, data, content_type=None, extra_headers=None):
        self.send_response(status)
        if status != 204:
            self.send_header("Content-Type", content_type or "application/json")
            self.send_header("Content-Length", str(len(data)))
        if extra_headers:
            for key, value in extra_headers.items():
                self.send_header(key, value)
        self.end_headers()
        if status != 204:
            self.wfile.write(data)


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8000"))
    log(f"listening on 0.0.0.0:{port}, model {MODEL}")
    start_warmup()
    ThreadingHTTPServer(("0.0.0.0", port), Handler).serve_forever()
