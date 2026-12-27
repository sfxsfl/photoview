# Face service for Photoview: finds faces with InsightFace models (SCRFD +
# ArcFace) on the CPU and sends rectangles and descriptors to Photoview.

FROM python:3.12-slim AS models
RUN apt-get update && apt-get install -y --no-install-recommends curl unzip ca-certificates \
    && rm -rf /var/lib/apt/lists/*
# The InsightFace model packs: their code is MIT licensed, the trained models
# are for non-commercial use only.
RUN mkdir -p /models/buffalo_l /models/buffalo_s \
    && curl -fsSL -o /tmp/buffalo_l.zip https://github.com/deepinsight/insightface/releases/download/v0.7/buffalo_l.zip \
    && unzip -j /tmp/buffalo_l.zip '*det_10g.onnx' '*w600k_r50.onnx' -d /models/buffalo_l \
    && curl -fsSL -o /tmp/buffalo_s.zip https://github.com/deepinsight/insightface/releases/download/v0.7/buffalo_s.zip \
    && unzip -j /tmp/buffalo_s.zip '*det_500m.onnx' '*w600k_mbf.onnx' -d /models/buffalo_s \
    && rm /tmp/*.zip && ls -l /models/*

FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    MODELS_DIR=/models
COPY requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir -r /tmp/requirements.txt && rm /tmp/requirements.txt
COPY --from=models /models /models
COPY app /app
# the same user as Photoview's, so it may read the same photos
RUN groupadd -r -g 999 photoview && useradd -r -u 999 -g photoview photoview
USER photoview
WORKDIR /app
ENTRYPOINT ["python", "-u", "/app/worker.py"]
