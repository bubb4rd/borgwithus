# BORG AI model server for a Runpod Serverless load balancing endpoint. Ollama answers the same
# /api/chat calls the edge functions already make; the active model is baked in so a cold worker
# only has to load it into GPU memory, never download it. worker.py fronts Ollama on PORT (default
# 8000), starts preloading on container boot, and answers the load balancer's GET /ping health
# check, which Ollama itself 404s.
#   endpoint: expose 8000/http, env PORT=8000 and PORT_HEALTH=8000. On port 80 the load
#   balancer's health checks never reached the worker, so it never took traffic.
FROM ollama/ollama:0.40.2

ARG MODEL=borg-llama
ARG BORG_GGUF_URL=https://huggingface.co/bubbard/borg-llama/resolve/main/borg-llama.Q4_K_M.gguf
# Only $MODEL is baked into /models so cold pulls stay as small as possible (~4 GB instead of ~8 GB
# with a second unused model). Ollama 0.40.2 logs "total blobs: 0" at startup even with it there;
# `ollama list` and the CI smoke test are the real check. 2048 is llama2-uncensored's own context
# (left unset, Ollama sizes it from VRAM and allocates far more KV cache than a roll needs), and
# OLLAMA_NUM_PARALLEL=1 / OLLAMA_MAX_LOADED_MODELS=1 keep cold VRAM allocation minimal.
ENV MODEL=$MODEL \
    OLLAMA_HOST=127.0.0.1:11434 \
    OLLAMA_MODELS=/models \
    OLLAMA_CONTEXT_LENGTH=2048 \
    OLLAMA_KEEP_ALIVE=-1 \
    OLLAMA_MAX_LOADED_MODELS=1 \
    OLLAMA_NUM_PARALLEL=1

RUN apt-get update && \
    apt-get install -y --no-install-recommends python3 curl ca-certificates && \
    rm -rf /var/lib/apt/lists/*

COPY Modelfile /Modelfile

RUN ollama serve & pid=$! && \
    until ollama list >/dev/null 2>&1; do sleep 0.5; done && \
    if [ "$MODEL" = "borg-llama" ]; then \
      curl -fL --retry 3 -o /borg-llama.Q4_K_M.gguf "$BORG_GGUF_URL" && \
      ollama create borg-llama -f /Modelfile && \
      rm -f /borg-llama.Q4_K_M.gguf; \
    else \
      ollama pull "$MODEL"; \
    fi && \
    rm -f /Modelfile && \
    kill "$pid" && \
    wait "$pid" || true

COPY worker.py /worker.py

EXPOSE 8000
ENTRYPOINT ["/bin/sh", "-c", "ollama serve & exec python3 /worker.py"]
CMD []
