# Personal agent (FastAPI) + the static site it serves.
# SITE_SRC is the folder with the site: `example` (default, a minimal page) or your own build, e.g. `dist`.
FROM python:3.13-slim
ARG SITE_SRC=example

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 \
    SITE_DIR=/app/site DATA_DIR=/data COOKIE_SECURE=1 TRUST_PROXY=1

WORKDIR /app/server
# seed_projects.json is optional (gitignored); the [n] glob lets the build go on without it
COPY server/requirements.txt server/seed_projects.jso[n] ./
RUN pip install --no-cache-dir -r requirements.txt

COPY server/app ./app
COPY server/admin ./admin
COPY server/knowledge ./knowledge
COPY ${SITE_SRC} /app/site
COPY agent-chat.js agent-chat.css /app/site/

RUN useradd --system --uid 10001 --home /app app && mkdir -p /data && chown app /data
USER app
VOLUME ["/data"]
EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=4s --start-period=10s \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/api/projects', timeout=3).status == 200 else 1)"

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
