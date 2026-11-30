FROM python:3.11-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY main.py .
COPY static ./static
EXPOSE 8300
HEALTHCHECK --interval=10s --timeout=5s --start-period=5s --retries=10 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8300/health')"
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8300"]
