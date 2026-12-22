"""Unit tests for infra/ollama-worker/worker.py cold-start preloading and forwarding."""

import http.client
import json
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import worker


class MockOllamaState:
    def __init__(self, load_delay=0.15):
        self.load_delay = load_delay
        self.loaded = False
        self.load_calls = 0
        self.ps_calls = 0
        self.last_chat = None


def make_ollama_handler(state):
    class OllamaHandler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_GET(self):
            if self.path == "/api/version":
                self._json(200, {"version": "0.40.2"})
            elif self.path == "/api/ps":
                state.ps_calls += 1
                models = [{"name": "borg-llama:latest"}] if state.loaded else []
                self._json(200, {"models": models})
            else:
                self._json(404, {"error": "not found"})

        def do_POST(self):
            length = int(self.headers.get("Content-Length") or 0)
            payload = json.loads(self.rfile.read(length) or b"{}")
            if self.path == "/api/generate":
                state.load_calls += 1
                time.sleep(state.load_delay)
                state.loaded = True
                self._json(200, {"done": True})
            elif self.path == "/api/chat":
                state.last_chat = payload
                self._json(200, {"message": {"content": "Ron Burgundy -> Ron Borgundy"}})
            else:
                self._json(404, {"error": "not found"})

        def _json(self, status, data):
            raw = json.dumps(data).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

    return OllamaHandler


class WorkerColdStartTests(unittest.TestCase):
    def setUp(self):
        self.orig_ollama = worker.OLLAMA
        self.orig_model = worker.MODEL
        self.orig_poll = worker.OLLAMA_POLL_INTERVAL
        self.orig_retry = worker.LOAD_RETRY_INTERVAL
        worker.OLLAMA_POLL_INTERVAL = 0.02
        worker.LOAD_RETRY_INTERVAL = 0.02
        worker.MODEL = "borg-llama"
        worker.warmed.clear()
        worker.last_health[0] = None

    def tearDown(self):
        worker.warmed.set()
        worker.OLLAMA = self.orig_ollama
        worker.MODEL = self.orig_model
        worker.OLLAMA_POLL_INTERVAL = self.orig_poll
        worker.LOAD_RETRY_INTERVAL = self.orig_retry

    def _start_worker(self):
        server = ThreadingHTTPServer(("127.0.0.1", 0), worker.Handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(server.shutdown)
        self.addCleanup(server.server_close)
        return server.server_address[1]

    def _request(self, port, method, path, body=None, headers=None):
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
        try:
            conn.request(method, path, body=body, headers=headers or {})
            resp = conn.getresponse()
            return resp.status, resp.read()
        finally:
            conn.close()

    def test_preloads_on_boot_without_waiting_for_ping_and_transitions_204_to_200(self):
        state = MockOllamaState(load_delay=0.15)
        ollama = ThreadingHTTPServer(("127.0.0.1", 0), make_ollama_handler(state))
        ollama_port = ollama.server_address[1]
        worker.OLLAMA = f"http://127.0.0.1:{ollama_port}"
        worker_port = self._start_worker()

        # Start warmup BEFORE Ollama starts serving (simulates ollama serve booting after worker.py).
        worker.start_warmup()
        time.sleep(0.06)

        # /ping must return 204 immediately without hitting /api/ps while warming up.
        status, _ = self._request(worker_port, "GET", "/ping")
        self.assertEqual(status, 204)
        self.assertEqual(state.ps_calls, 0)

        # Now start Ollama; warmup_model should discover it and load the model without another /ping.
        ollama_thread = threading.Thread(target=ollama.serve_forever, daemon=True)
        ollama_thread.start()
        self.addCleanup(ollama.shutdown)
        self.addCleanup(ollama.server_close)

        self.assertTrue(worker.warmed.wait(timeout=3.0))
        self.assertEqual(state.load_calls, 1)

        status, body = self._request(worker_port, "GET", "/ping")
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body), {"status": "ready"})

        # Normal POST /api/chat forwarding works.
        chat_body = json.dumps({"model": "borg-llama", "messages": [{"role": "user", "content": "hi"}]}).encode()
        status, body = self._request(
            worker_port, "POST", "/api/chat", body=chat_body, headers={"Content-Type": "application/json"}
        )
        self.assertEqual(status, 200)
        self.assertIn(b"Ron Borgundy", body)

        # Chunked POST /api/chat forwarding also works.
        chunked = f"{len(chat_body):x}\r\n".encode() + chat_body + b"\r\n0\r\n\r\n"
        status, body = self._request(
            worker_port,
            "POST",
            "/api/chat",
            body=chunked,
            headers={"Content-Type": "application/json", "Transfer-Encoding": "chunked"},
        )
        self.assertEqual(status, 200)
        self.assertIn(b"Ron Borgundy", body)

        # If Ollama unloads the model later, /ping drops back to 204 and retriggers warmup.
        state.loaded = False
        status, _ = self._request(worker_port, "GET", "/ping")
        self.assertEqual(status, 204)
        self.assertTrue(worker.warmed.wait(timeout=3.0))
        self.assertEqual(state.load_calls, 2)
        status, _ = self._request(worker_port, "GET", "/ping")
        self.assertEqual(status, 200)


if __name__ == "__main__":
    unittest.main()
