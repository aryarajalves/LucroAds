import logging
import os
import re
import struct
from datetime import datetime, time, timezone
from typing import Any, Dict, List, Optional, Tuple

import httpx

from app.core.timezone import get_business_tz

logger = logging.getLogger(__name__)

DOCKER_SOCKET_PATH = "/var/run/docker.sock"

# Whitelist estrita de serviços permitidos (evita acesso a contêineres de outros projetos)
ALLOWED_CONTAINERS: Dict[str, Dict[str, str]] = {
    "backend": {
        "container": os.getenv("DOCKER_BACKEND_CONTAINER", "lucroads_backend"),
        "label": "Backend (FastAPI)",
    },
    "frontend": {
        "container": os.getenv("DOCKER_FRONTEND_CONTAINER", "lucroads_frontend"),
        "label": "Frontend (Nginx)",
    },
}

HTTP_LOG_PATTERN = re.compile(
    r'"(GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)\s+[^"]+\s+HTTP/[\d.]+"\s+\d{3}',
    re.IGNORECASE,
)


def demux_docker_log_stream(raw_bytes: bytes) -> List[str]:
    """Decodifica frames multiplexados de 8 bytes do Docker Engine Logs API (ou texto plano)."""
    if not raw_bytes:
        return []

    # Detecta se começa com header de 8 bytes do Docker (stream_type em 1..2, bytes 1..3 = 0)
    if len(raw_bytes) >= 8 and raw_bytes[0] in (1, 2) and raw_bytes[1:4] == b"\x00\x00\x00":
        chunks: List[str] = []
        offset = 0
        total = len(raw_bytes)
        while offset + 8 <= total:
            stream_type = raw_bytes[offset]
            if stream_type not in (1, 2) or raw_bytes[offset + 1 : offset + 4] != b"\x00\x00\x00":
                chunks.append(raw_bytes[offset:].decode("utf-8", errors="replace"))
                break
            size = struct.unpack(">I", raw_bytes[offset + 4 : offset + 8])[0]
            offset += 8
            payload = raw_bytes[offset : offset + size]
            chunks.append(payload.decode("utf-8", errors="replace"))
            offset += size
        text = "".join(chunks)
    else:
        text = raw_bytes.decode("utf-8", errors="replace")

    return [line for line in text.splitlines() if line.strip()]


def classify_log_line(message: str) -> str:
    """Classifica linha de log em 'http', 'error', 'warn' ou 'info'."""
    if HTTP_LOG_PATTERN.search(message):
        return "http"
    upper = message.upper()
    if any(tok in upper for tok in ("[ERROR]", "ERROR:", "TRACEBACK", "EXCEPTION", "CRITICAL", "FATAL")):
        return "error"
    if any(tok in upper for tok in ("[WARNING]", "WARNING:", "WARN:", "[WARN]")):
        return "warn"
    return "info"


def parse_docker_timestamp_line(raw_line: str) -> Tuple[Optional[str], str]:
    """Extrai timestamp RFC3339 do início da linha Docker e converte para Horário de Brasília."""
    parts = raw_line.split(" ", 1)
    if len(parts) == 2 and "T" in parts[0] and len(parts[0]) >= 20:
        ts_raw, msg = parts[0], parts[1]
        try:
            # Normaliza nanossegundos para microssegundos (Python fromisoformat)
            cleaned = ts_raw.replace("Z", "+00:00")
            if "." in cleaned:
                base, rest = cleaned.split(".", 1)
                tz_idx = max(rest.find("+"), rest.find("-"))
                if tz_idx != -1:
                    frac = rest[:tz_idx][:6].ljust(6, "0")
                    cleaned = f"{base}.{frac}{rest[tz_idx:]}"
            dt_utc = datetime.fromisoformat(cleaned)
            if dt_utc.tzinfo is None:
                dt_utc = dt_utc.replace(tzinfo=timezone.utc)
            dt_sp = dt_utc.astimezone(get_business_tz())
            return dt_sp.strftime("%d/%m/%Y %H:%M:%S"), msg
        except ValueError:
            pass
    return None, raw_line


def _build_since_until_epoch(
    date_str: Optional[str],
    time_from: Optional[str],
    time_to: Optional[str],
) -> Tuple[Optional[int], Optional[int]]:
    if not date_str:
        return None, None
    tz_sp = get_business_tz()
    d = datetime.strptime(date_str, "%Y-%m-%d").date()

    t_start = time(0, 0, 0)
    if time_from:
        hh, mm = [int(x) for x in time_from.split(":")[:2]]
        t_start = time(hh, mm, 0)

    t_end = time(23, 59, 59)
    if time_to:
        hh, mm = [int(x) for x in time_to.split(":")[:2]]
        t_end = time(hh, mm, 59)

    dt_start = datetime.combine(d, t_start, tzinfo=tz_sp)
    dt_end = datetime.combine(d, t_end, tzinfo=tz_sp)
    return int(dt_start.timestamp()), int(dt_end.timestamp())


def fetch_container_logs(
    service_key: str,
    tail: int = 100,
    search: Optional[str] = None,
    log_type: str = "all",
    date_str: Optional[str] = None,
    time_from: Optional[str] = None,
    time_to: Optional[str] = None,
) -> Dict[str, Any]:
    if service_key not in ALLOWED_CONTAINERS:
        raise ValueError(f"Serviço '{service_key}' não permitido.")

    container_name = ALLOWED_CONTAINERS[service_key]["container"]
    tail = max(10, min(tail, 1000))
    since_ts, until_ts = _build_since_until_epoch(date_str, time_from, time_to)

    params: Dict[str, Any] = {
        "stdout": "1",
        "stderr": "1",
        "timestamps": "1",
        "tail": str(tail),
    }
    if since_ts is not None:
        params["since"] = str(since_ts)
    if until_ts is not None:
        params["until"] = str(until_ts)

    raw_lines: List[str] = []
    source_error: Optional[str] = None

    if os.path.exists(DOCKER_SOCKET_PATH):
        try:
            transport = httpx.HTTPTransport(uds=DOCKER_SOCKET_PATH)
            with httpx.Client(transport=transport, timeout=10.0) as client:
                resp = client.get(
                    f"http://docker/containers/{container_name}/logs",
                    params=params,
                )
            if resp.status_code == 200:
                raw_lines = demux_docker_log_stream(resp.content)
            else:
                source_error = f"Docker API retornou HTTP {resp.status_code} para {container_name}."
        except Exception as exc:
            logger.error("Erro ao ler logs do contêiner %s: %s", container_name, exc)
            source_error = f"Erro ao consultar Docker socket: {exc}"
    else:
        source_error = "Docker socket não montado neste ambiente."

    parsed_entries: List[Dict[str, Any]] = []
    counts = {"all": 0, "info": 0, "warn": 0, "error": 0, "http": 0}
    search_norm = (search or "").strip().lower()

    for line in raw_lines:
        ts_br, msg = parse_docker_timestamp_line(line)
        if search_norm and search_norm not in msg.lower() and (not ts_br or search_norm not in ts_br.lower()):
            continue
        level = classify_log_line(msg)
        counts["all"] += 1
        counts[level] += 1
        parsed_entries.append(
            {
                "timestamp": ts_br,
                "level": level,
                "message": msg,
            }
        )

    if log_type != "all" and log_type in ("info", "warn", "error", "http"):
        filtered_entries = [e for e in parsed_entries if e["level"] == log_type]
    else:
        filtered_entries = parsed_entries

    # Numera sequencialmente para exibição no terminal
    numbered = [
        {"line_number": idx + 1, **entry}
        for idx, entry in enumerate(filtered_entries)
    ]

    return {
        "service": service_key,
        "container": container_name,
        "command": f"docker logs --tail {tail} {container_name}",
        "counts": counts,
        "total_lines": len(numbered),
        "lines": numbered,
        "error": source_error,
    }
