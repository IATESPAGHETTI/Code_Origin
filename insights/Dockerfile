FROM python:3.11-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates && rm -rf /var/lib/apt/lists/*
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY main.py graph.py ci.py mirror.py workspace.py ./
RUN useradd --uid 10001 --no-create-home app
USER app
EXPOSE 8500
HEALTHCHECK --interval=15s --timeout=5s --start-period=5s --retries=5 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8500/health')"
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8500"]
