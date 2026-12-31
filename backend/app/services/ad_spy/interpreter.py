import re
from datetime import date
from typing import Optional, Tuple
from urllib.parse import parse_qs, urlparse

from app.core.timezone import today_business

CHECKOUT_HINTS = (
    "hotmart.com",
    "pay.hotmart",
    "kiwify.com",
    "pay.kiwify",
    "kirvano.com",
    "cakto.com",
    "braip.com",
    "eduzz.com",
    "ticto.com",
    "monetizze.com",
    "yampi.com",
    "checkout",
)

WHATSAPP_HINTS = (
    "wa.me",
    "api.whatsapp.com",
    "chat.whatsapp.com",
    "whatsapp.com/send",
)

QUIZ_HINTS = (
    "quiz",
    "typebot",
    "inlead",
    "xquiz",
    "caktoquiz",
    "teste-",
    "avaliacao",
    "diagnostico",
)

VSL_HINTS = (
    "vsl",
    "pv",
    "pagina",
    "oferta",
    "video",
    "aula",
    "masterclass",
    "metodo",
    "sistema",
)


def extract_ad_id_from_library_url(url: Optional[str]) -> Optional[str]:
    """Extrai o ID numérico de um link da Biblioteca de Anúncios da Meta."""
    if not url or not url.strip():
        return None
    try:
        parsed = urlparse(url.strip())
        qs = parse_qs(parsed.query)
        raw_id = (qs.get("id") or qs.get("ad_id") or [None])[0]
        if raw_id and re.fullmatch(r"\d{5,30}", raw_id.strip()):
            return raw_id.strip()
    except Exception:
        return None
    return None


def detect_funnel_type(
    destination_url: Optional[str],
    ad_copy: Optional[str] = None,
) -> str:
    """Identifica o provável tipo de funil pela URL de destino e texto do anúncio."""
    url_low = (destination_url or "").strip().lower()
    copy_low = (ad_copy or "").strip().lower()

    if any(h in url_low for h in WHATSAPP_HINTS):
        return "whatsapp"
    if any(h in url_low for h in CHECKOUT_HINTS):
        return "checkout"
    if any(h in url_low for h in QUIZ_HINTS):
        return "quiz"
    if any(h in url_low for h in VSL_HINTS):
        return "vsl"

    # Heurística secundária pela copy quando a URL é genérica
    if "whatsapp" in copy_low or "chama no zap" in copy_low:
        return "whatsapp"
    if "quiz" in copy_low or "faça o teste" in copy_low or "responda" in copy_low:
        return "quiz"
    if url_low.startswith(("http://", "https://")):
        return "vsl"
    return "other"


def compute_scale_metrics(
    started_at: Optional[date] = None,
    variations_count: int = 1,
    active_days_override: Optional[int] = None,
) -> Tuple[int, str]:
    """Calcula dias ativos (fuso Brasil) e classifica o Termômetro de Escala."""
    variations = max(1, int(variations_count or 1))
    if active_days_override is not None and active_days_override >= 0:
        active_days = int(active_days_override)
    elif started_at is not None:
        delta = (today_business() - started_at).days
        active_days = max(0, delta)
    else:
        active_days = 0

    if active_days >= 15 or variations >= 5:
        return active_days, "scaling"
    if active_days >= 7 or variations >= 3:
        return active_days, "validating"
    return active_days, "testing"


SPANISH_MARKERS = (
    "¿",
    "¡",
    "ñ",
    " tu futuro",
    " para ti",
    " descubre ",
    " lecturas ",
    " haz clic",
    " aquí",
    " también",
    " salud",
    " carrera",
    " quieres ",
    " tienes ",
    " conoce ",
    " sin costo",
    " regístrate",
    " gratis!",
    "¡lee!",
    " personalizado",
    " personalizadas",
)

PORTUGUESE_MARKERS = (
    "ç",
    "ã",
    "õ",
    " você",
    " agora",
    " descubra",
    " faça ",
    " grátis",
    " hoje",
    " saiba mais",
    " também",
    " apenas ",
    " atendimento",
    " clique ",
    " seu ",
    " sua ",
    " não ",
)

ENGLISH_MARKERS = (
    " discover ",
    " learn more",
    " your future",
    " download ",
    " install ",
    " get started",
    " click here",
    " watch now",
    " free trial",
    " shop now",
)


def detect_ad_language(headline: Optional[str], ad_copy: Optional[str]) -> str:
    """Detecta idioma predominante (pt, es, en ou unknown) na copy e título do anúncio."""
    combined = f" {(headline or '')} {(ad_copy or '')} ".lower()
    if len(combined.strip()) < 6:
        return "unknown"

    # Caracteres exclusivos do espanhol
    if "¿" in combined or "¡" in combined or "ñ" in combined:
        return "es"

    es_hits = sum(1 for m in SPANISH_MARKERS if m in combined)
    pt_hits = sum(1 for m in PORTUGUESE_MARKERS if m in combined)
    en_hits = sum(1 for m in ENGLISH_MARKERS if m in combined)

    if es_hits >= 2 and es_hits > pt_hits:
        return "es"
    if pt_hits >= 1 and pt_hits >= es_hits and pt_hits >= en_hits:
        return "pt"
    if en_hits >= 2 and en_hits > pt_hits and en_hits > es_hits:
        return "en"
    return "unknown"


APP_URL_HINTS = (
    "play.google.com",
    "apps.apple.com",
    "itunes.apple.com",
    "onelink.me",
    "app.adjust",
    "app.link",
)
APP_CTA_HINTS = ("instalar", "install", "baixar", "download", "usar aplicativo", "use app")

INSTAGRAM_HINTS = ("instagram.com", "ig.me")

ECOMMERCE_URL_HINTS = (
    "myshopify.com",
    "shopify.com",
    "nuvemshop",
    "lojavirtual",
    "tray.com",
    "vtex",
    "woocommerce",
    "mercadolivre",
    "shopee.com",
    "amazon.com",
    "magazineluiza",
    "/products/",
    "/produtos/",
    "/collections/",
    "/colecoes/",
)
ECOMMERCE_TEXT_HINTS = (
    "frete grátis",
    "frete gratis",
    "enviamos para todo",
    "entrega em todo o brasil",
    "semijoias",
    "joias e semijoias",
    "prata 925",
    "banhado a ouro",
    "anti-alérgic",
    "antialérgic",
    "acessórios",
    "compre joias",
    "compre na loja",
    "tamanhos p",
    "camiseta",
    "vestido",
    "tênis",
)

INFOPRODUCT_TEXT_HINTS = (
    "e-book",
    "ebook",
    "curso",
    "mentoria",
    "método",
    "treinamento",
    "aula gratuita",
    "masterclass",
    "quiz",
    "mapa astral",
    "guia completo",
    "acesso imediato",
    "assistir a apresentação",
    "apresentação",
    "vsl",
    "bússola",
    "desbloquei",
)


def detect_offer_category(
    destination_url: Optional[str],
    ad_copy: Optional[str] = None,
    headline: Optional[str] = None,
    cta_text: Optional[str] = None,
    funnel_type: Optional[str] = None,
) -> str:
    """Classifica o tipo de oferta/negócio: infoproduto, ecommerce, app, instagram, whatsapp ou outro."""
    url_low = (destination_url or "").strip().lower()
    cta_low = (cta_text or "").strip().lower()
    text_low = f" {(headline or '')} {(ad_copy or '')} ".lower()

    if any(h in url_low for h in APP_URL_HINTS) or any(h in cta_low for h in APP_CTA_HINTS):
        return "app"
    if "app " in text_low or "aplicativo" in text_low or "ai palm" in text_low:
        if not any(h in url_low for h in CHECKOUT_HINTS):
            return "app"

    if any(h in url_low for h in INSTAGRAM_HINTS) or "instagram" in cta_low:
        return "instagram"

    if funnel_type == "whatsapp" or any(h in url_low for h in WHATSAPP_HINTS) or "whatsapp" in cta_low:
        return "whatsapp"

    if any(h in url_low for h in ECOMMERCE_URL_HINTS) or any(h in text_low for h in ECOMMERCE_TEXT_HINTS):
        return "ecommerce"

    if (
        funnel_type in ("quiz", "checkout")
        or any(h in url_low for h in CHECKOUT_HINTS)
        or any(h in url_low for h in QUIZ_HINTS)
        or any(h in text_low for h in INFOPRODUCT_TEXT_HINTS)
        or funnel_type == "vsl"
    ):
        return "infoproduto"

    return "outro"
