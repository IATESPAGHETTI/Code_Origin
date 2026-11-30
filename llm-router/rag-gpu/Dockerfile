# CodeOrigin's search service with the graphics-card (CUDA) build of torch, so indexing runs on the NVIDIA GPU.
# Built on top of the original image, which is left untouched: removing compose.gpu.yml switches back.
FROM codeorigin/rag:dev-sentence
USER root
RUN pip install --no-cache-dir torch==2.14.1+cu126 --index-url https://download.pytorch.org/whl/cu126
USER app
