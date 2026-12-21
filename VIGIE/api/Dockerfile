# API VIGIE — image de production.
# Contexte de build = dossier api/ (docker compose) ; les JSON générés (clusters, KPI) sont montés ou copiés dans /data.
FROM python:3.14-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONUTF8=1 \
    PIP_NO_CACHE_DIR=1 \
    VIGIE_DATA_DIR=/data

WORKDIR /srv/api

RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/*

COPY api/requirements.txt .
RUN pip install -r requirements.txt

COPY api/app ./app
COPY api/registry ./registry
COPY api/artifacts ./artifacts
COPY web/public/data /data
EXPOSE 8000
# Render et Hugging Face Spaces fournissent $PORT ; 8000 par défaut.
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
