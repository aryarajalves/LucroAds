#!/bin/sh
set -e

WORKERS="${UVICORN_WORKERS:-1}"

echo "[LucroAds] Iniciando backend FastAPI (workers=${WORKERS}) na porta interna 8000..."
uvicorn app.main:app --host 127.0.0.1 --port 8000 --workers "${WORKERS}" --proxy-headers --forwarded-allow-ips="*" &
BACKEND_PID=$!

echo "[LucroAds] Iniciando Nginx (Frontend + Proxy /api/) na porta 80..."
nginx -g "daemon off;" &
NGINX_PID=$!

term_handler() {
  echo "[LucroAds] Encerrando serviços..."
  kill -TERM "$BACKEND_PID" "$NGINX_PID" 2>/dev/null || true
  wait "$BACKEND_PID" "$NGINX_PID" 2>/dev/null || true
  exit 0
}

trap term_handler TERM INT

# Aguarda qualquer um dos processos terminar
while kill -0 "$BACKEND_PID" 2>/dev/null && kill -0 "$NGINX_PID" 2>/dev/null; do
  sleep 2
done

echo "[LucroAds] Um dos processos encerrou inesperadamente. Finalizando container."
kill -TERM "$BACKEND_PID" "$NGINX_PID" 2>/dev/null || true
wait "$BACKEND_PID" "$NGINX_PID" 2>/dev/null || true
exit 1
