import logging
import mimetypes
import uuid
from pathlib import Path
from typing import Optional, Tuple
from urllib.parse import urlparse

import httpx

from app.core.config import get_settings
from app.services.backup_service import _get_s3_client, is_b2_configured
from app.services.infra_monitor import validate_safe_webhook_url

logger = logging.getLogger(__name__)

MAX_SPY_MEDIA_BYTES = 35 * 1024 * 1024  # 35 MB
ALLOWED_MEDIA_MIME = {
    "video/mp4": (".mp4", "video"),
    "video/webm": (".webm", "video"),
    "image/jpeg": (".jpg", "image"),
    "image/jpg": (".jpg", "image"),
    "image/png": (".png", "image"),
    "image/webp": (".webp", "image"),
}
ALLOWED_EXT_TO_TYPE = {
    ".mp4": ("video/mp4", "video"),
    ".webm": ("video/webm", "video"),
    ".jpg": ("image/jpeg", "image"),
    ".jpeg": ("image/jpeg", "image"),
    ".png": ("image/png", "image"),
    ".webp": ("image/webp", "image"),
}


def _get_local_spy_media_dir() -> Path:
    base = (Path(get_settings().backup_local_dir).resolve() / "spy_media").resolve()
    base.mkdir(parents=True, exist_ok=True)
    return base


def _safe_local_media_path(stored_key: str) -> Path:
    base = _get_local_spy_media_dir()
    candidate = (base / Path(stored_key).name).resolve()
    if not candidate.is_relative_to(base):
        raise ValueError("Caminho de mídia do Espião inválido.")
    return candidate


def _resolve_ext_and_type(content_type: str, media_url: str) -> Tuple[str, str, str]:
    clean_ct = (content_type or "").split(";")[0].strip().lower()
    if clean_ct in ALLOWED_MEDIA_MIME:
        ext, mtype = ALLOWED_MEDIA_MIME[clean_ct]
        return ext, clean_ct, mtype

    path_ext = Path(urlparse(media_url).path).suffix.lower()
    if path_ext in ALLOWED_EXT_TO_TYPE:
        ct, mtype = ALLOWED_EXT_TO_TYPE[path_ext]
        return path_ext, ct, mtype

    raise ValueError(
        "Formato de mídia não suportado. Permitidos: MP4, WebM, JPG, PNG e WebP."
    )


async def store_remote_media(
    media_url: str,
    http_client: Optional[httpx.AsyncClient] = None,
) -> Tuple[str, str, str]:
    """Baixa vídeo/imagem com proteção anti-SSRF e salva no Backblaze B2 (ou fallback local).

    Retorna: (storage_backend, stored_media_key, detected_media_type)
    """
    safe_url = validate_safe_webhook_url(media_url)
    if not safe_url:
        raise ValueError("URL de mídia inválida ou bloqueada pela proteção anti-SSRF.")

    chunks: list[bytes] = []
    total_bytes = 0
    content_type = ""

    if http_client is not None:
        resp = await http_client.get(safe_url, timeout=20.0)
        if resp.status_code >= 400:
            raise ValueError(f"Não foi possível baixar a mídia (HTTP {resp.status_code}).")
        content_type = resp.headers.get("content-type", "")
        raw_bytes = resp.content
        if len(raw_bytes) > MAX_SPY_MEDIA_BYTES:
            raise ValueError("Mídia excede o limite máximo de 35 MB.")
        if not raw_bytes:
            raise ValueError("Arquivo de mídia vazio.")
    else:
        async with httpx.AsyncClient(timeout=25.0, follow_redirects=False) as client:
            async with client.stream("GET", safe_url) as resp:
                if resp.status_code >= 400:
                    raise ValueError(f"Não foi possível baixar a mídia (HTTP {resp.status_code}).")
                content_type = resp.headers.get("content-type", "")
                async for chunk in resp.aiter_bytes(65536):
                    total_bytes += len(chunk)
                    if total_bytes > MAX_SPY_MEDIA_BYTES:
                        raise ValueError("Mídia excede o limite máximo de 35 MB.")
                    chunks.append(chunk)
        raw_bytes = b"".join(chunks)
        if not raw_bytes:
            raise ValueError("Arquivo de mídia vazio.")

    ext, clean_ct, media_type = _resolve_ext_and_type(content_type, safe_url)
    filename = f"spy_{uuid.uuid4().hex}{ext}"

    if is_b2_configured():
        try:
            s = get_settings()
            b2_key = f"lucroads/spy_media/{filename}"
            s3 = _get_s3_client()
            s3.put_object(
                Bucket=s.b2_bucket_name.strip(),
                Key=b2_key,
                Body=raw_bytes,
                ContentType=clean_ct,
            )
            logger.info("Mídia do Espião salva no Backblaze B2: key=%s (%d bytes)", b2_key, len(raw_bytes))
            return "b2", b2_key, media_type
        except Exception as exc:
            logger.warning(
                "Falha ao salvar mídia do Espião no Backblaze B2 (usando fallback local): %s",
                exc,
            )

    local_path = _safe_local_media_path(filename)
    local_path.write_bytes(raw_bytes)
    logger.info("Mídia do Espião salva localmente (fallback): %s (%d bytes)", filename, len(raw_bytes))
    return "local", filename, media_type


def read_stored_media(storage_backend: str, stored_media_key: str) -> Tuple[bytes, str]:
    """Lê bytes da mídia armazenada no B2 ou disco local junto com o Content-Type."""
    if not stored_media_key or storage_backend == "none":
        raise FileNotFoundError("Mídia não armazenada.")

    ext = Path(stored_media_key).suffix.lower()
    content_type = ALLOWED_EXT_TO_TYPE.get(ext, (mimetypes.guess_type(stored_media_key)[0] or "application/octet-stream", "unknown"))[0]

    if storage_backend == "b2":
        s = get_settings()
        s3 = _get_s3_client()
        obj = s3.get_object(Bucket=s.b2_bucket_name.strip(), Key=stored_media_key)
        return obj["Body"].read(), content_type

    if storage_backend == "local":
        path = _safe_local_media_path(stored_media_key)
        if not path.exists():
            raise FileNotFoundError("Arquivo de mídia local não encontrado.")
        return path.read_bytes(), content_type

    raise FileNotFoundError("Backend de armazenamento desconhecido.")


def delete_stored_media(storage_backend: str, stored_media_key: Optional[str]) -> None:
    """Remove a mídia do B2 ou disco local de forma resiliente (sem interromper exclusão)."""
    if not stored_media_key or storage_backend == "none":
        return
    try:
        if storage_backend == "b2" and is_b2_configured():
            s = get_settings()
            _get_s3_client().delete_object(Bucket=s.b2_bucket_name.strip(), Key=stored_media_key)
        elif storage_backend == "local":
            path = _safe_local_media_path(stored_media_key)
            if path.exists():
                path.unlink()
    except Exception as exc:
        logger.warning("Erro ao remover mídia armazenada (%s/%s): %s", storage_backend, stored_media_key, exc)
