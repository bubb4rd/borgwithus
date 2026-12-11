# BORG AI model server for a Runpod Serverless load balancing endpoint. Ollama answers the same
# /api/chat calls the edge functions already make; the model is baked in so a cold worker only
# has to load it into GPU memory, never download it. worker.py fronts Ollama on PORT (default 8000)
# and answers the load balancer's GET /ping health check, which Ollama itself 404s.
#   endpoint: expose 8000/http, env PORT=8000 and PORT_HEALTH=8000. On port 80 the load
#   balancer's health checks never reached the worker, so it never took traffic.
FROM ollama/ollama:0.40.2

ARG MODEL=borg-llama
ARG BORG_GGUF_URL=https://huggingface.co/bubbard/borg-llama/resolve/main/borg-llama.Q4_K_M.gguf
# The models are pulled/created into /models at build time. Ollama 0.40.2 logs "total blobs: 0" at startup
# even with them there; `ollama list` and the CI smoke test are the real check. 2048 is
# llama2-uncensored's own context; left unset, Ollama sizes it from VRAM (32768 on a 24 GB card)
# and loads far more than a roll needs.
ENV MODEL=$MODEL \
    OLLAMA_HOST=127.0.0.1:11434 \
    OLLAMA_MODELS=/models \
    OLLAMA_CONTEXT_LENGTH=2048

RUN apt-get update && \
    apt-get install -y --no-install-recommends python3 curl ca-certificates && \
    rm -rf /var/lib/apt/lists/*

COPY Modelfile /Modelfile

RUN curl -fL --retry 3 -o /borg-llama.Q4_K_M.gguf "$BORG_GGUF_URL" && \
    ollama serve & pid=$! && \
    until ollama list >/dev/null 2>&1; do sleep 1; done && \
    ollama pull llama2-uncensored && \
    ollama create borg-llama -f /Modelfile && \
    kill "$pid" && \
    rm -f /borg-llama.Q4_K_M.gguf /Modelfile

COPY worker.py /worker.py

EXPOSE 8000
ENTRYPOINT ["/bin/sh", "-c", "ollama serve & exec python3 /worker.py"]
CMD []
