import logging
import re
from html.parser import HTMLParser
from typing import Any, Dict, List, Optional
from urllib.parse import urljoin

import httpx

from app.core.timezone import now_business
from app.services.infra_monitor import validate_safe_webhook_url

logger = logging.getLogger(__name__)

MAX_HTML_BYTES = 2 * 1024 * 1024  # 2 MB
MAX_REDIRECTS = 5

CHECKOUT_LINK_HINTS = (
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
    "wa.me",
    "api.whatsapp.com",
)

TOOL_SIGNATURES = {
    "Meta Pixel": ("connect.facebook.net", "fbq(", "facebook.com/tr"),
    "Google Tag Manager": ("googletagmanager.com",),
    "Typebot": ("typebot", "typebot.io"),
    "InLead": ("inlead", "inlead.digital"),
    "Vturb": ("converteai.net", "vturb", "smartplayer"),
    "Panda Video": ("pandavideo.com",),
    "Hotmart": ("hotmart.com", "pay.hotmart"),
    "Kiwify": ("kiwify.com",),
    "Elementor": ("elementor",),
    "WordPress": ("wp-content", "wp-includes"),
    "UTMify": ("utmify", "cdn.utmify.com.br"),
    "Cloudflare": ("cloudflare",),
}

PRICE_REGEX = re.compile(
    r"(?:R\$\s?\d{1,4}(?:[.,]\d{2})?|\$\s?\d{1,4}(?:[.,]\d{2})?)",
    flags=re.IGNORECASE,
)

RAW_CHECKOUT_URL_REGEX = re.compile(
    r"https?://(?:pay\.hotmart\.com|hotmart\.com/pt-br/marketplace/produtos|pay\.kiwify\.com\.br|pay\.kirvano\.com|pay\.cakto\.com\.br|sun\.eduzz\.com|payment\.ticto\.app|ev\.braip\.com)[^\s\"'<>\\]+",
    flags=re.IGNORECASE,
)

ORDER_BUMP_KEY_REGEX = re.compile(
    r'"(?:orderBumps|order_bumps|orderBump|order_bump|bumpProducts|additionalOffers|bumps)"\s*:\s*(\[[^\]]{5,12000}\]|\{[^\}]{5,4000}\})',
    flags=re.IGNORECASE | re.DOTALL,
)


def _extract_order_bump_hints(html: str) -> List[str]:
    """Extrai nomes, descrições e preços de Order Bumps presentes no HTML/JSON de checkouts."""
    hints: List[str] = []
    seen: set[str] = set()

    for match in ORDER_BUMP_KEY_REGEX.finditer(html):
        block = match.group(1)
        # Procura pares comuns de título/nome e preço dentro do JSON do checkout
        titles = re.findall(
            r'"(?:title|name|productName|product_name|offerName|headline)"\s*:\s*"([^"]{3,160})"',
            block,
            flags=re.IGNORECASE,
        )
        prices = re.findall(
            r'"(?:price|value|amount|offerPrice|formattedPrice)"\s*:\s*"?([R$\d.,\s]{1,24})"?',
            block,
            flags=re.IGNORECASE,
        )
        for idx, t in enumerate(titles):
            clean_t = t.strip()
            if "\\u" in clean_t:
                try:
                    clean_t = clean_t.encode("latin-1", errors="ignore").decode("unicode_escape").strip()
                except Exception:
                    pass
            if not clean_t or clean_t.lower() in seen:
                continue
            seen.add(clean_t.lower())
            price_str = f" ({prices[idx].strip()})" if idx < len(prices) and prices[idx].strip() else ""
            hints.append(f"{clean_t}{price_str}"[:200])
            if len(hints) >= 12:
                return hints
    return hints


class _FunnelHtmlExtractor(HTMLParser):
    def __init__(self, base_url: str):
        super().__init__()
        self.base_url = base_url
        self.title_parts: List[str] = []
        self.meta_description: str = ""
        self.headings: List[str] = []
        self.text_parts: List[str] = []
        self.links: List[str] = []

        self._in_title = False
        self._in_heading = False
        self._heading_buf: List[str] = []
        self._skip_depth = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, Optional[str]]]) -> None:
        t = tag.lower()
        attr_map = {k.lower(): (v or "") for k, v in attrs}
        if t in ("script", "style", "noscript", "svg"):
            self._skip_depth += 1
            return
        if t == "title":
            self._in_title = True
        elif t in ("h1", "h2"):
            self._in_heading = True
            self._heading_buf = []
        elif t == "meta":
            name = attr_map.get("name", "").lower()
            prop = attr_map.get("property", "").lower()
            if name == "description" or prop == "og:description":
                if not self.meta_description and attr_map.get("content"):
                    self.meta_description = attr_map["content"].strip()[:400]
        elif t == "a":
            href = attr_map.get("href", "").strip()
            if href and not href.startswith(("#", "javascript:", "mailto:", "tel:")):
                full = urljoin(self.base_url, href)
                if full.lower().startswith(("http://", "https://")):
                    self.links.append(full[:800])

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t in ("script", "style", "noscript", "svg"):
            self._skip_depth = max(0, self._skip_depth - 1)
            return
        if t == "title":
            self._in_title = False
        elif t in ("h1", "h2") and self._in_heading:
            self._in_heading = False
            joined = " ".join("".join(self._heading_buf).split()).strip()
            if joined and joined not in self.headings and len(self.headings) < 8:
                self.headings.append(joined[:220])

    def handle_data(self, data: str) -> None:
        if self._skip_depth > 0:
            return
        text = " ".join(data.split()).strip()
        if not text:
            return
        if self._in_title:
            self.title_parts.append(text)
        if self._in_heading:
            self._heading_buf.append(text + " ")
        if len(self.text_parts) < 600:
            self.text_parts.append(text)


def _extract_funnel_from_html(
    html: str,
    original_url: str,
    final_url: str,
    redirect_chain: List[str],
    http_status: int,
    existing_custom_steps: Optional[List[Dict[str, str]]] = None,
) -> Dict[str, Any]:
    parser = _FunnelHtmlExtractor(final_url)
    parser.feed(html)

    title = " ".join(parser.title_parts).strip()[:240] or None
    text_excerpt = " ".join(parser.text_parts)[:6000]
    low_html = html.lower()

    checkout_links: List[str] = []
    seen_links: set[str] = set()
    for link in parser.links:
        low_l = link.lower()
        if any(h in low_l for h in CHECKOUT_LINK_HINTS) and link not in seen_links:
            seen_links.add(link)
            checkout_links.append(link)
            if len(checkout_links) >= 10:
                break
    for raw_link in RAW_CHECKOUT_URL_REGEX.findall(html):
        clean_link = raw_link.rstrip(".,;)")[:800]
        if clean_link not in seen_links:
            seen_links.add(clean_link)
            checkout_links.append(clean_link)
            if len(checkout_links) >= 12:
                break

    detected_tools = [
        tool
        for tool, markers in TOOL_SIGNATURES.items()
        if any(m in low_html for m in markers)
    ]

    raw_prices = PRICE_REGEX.findall(text_excerpt)
    detected_prices: List[str] = []
    for p in raw_prices:
        norm = " ".join(p.split())
        if norm not in detected_prices:
            detected_prices.append(norm)
        if len(detected_prices) >= 15:
            break

    detected_order_bumps = _extract_order_bump_hints(html)

    return {
        "original_url": original_url,
        "final_url": final_url,
        "redirect_chain": redirect_chain,
        "http_status": http_status,
        "title": title,
        "meta_description": parser.meta_description or None,
        "headings": parser.headings,
        "text_excerpt": text_excerpt or None,
        "checkout_links": checkout_links,
        "detected_prices": detected_prices,
        "detected_order_bumps": detected_order_bumps,
        "detected_tools": detected_tools,
        "custom_steps": list(existing_custom_steps or []),
        "captured_at": now_business().isoformat(),
    }


async def capture_funnel_snapshot(
    destination_url: str,
    existing_custom_steps: Optional[List[Dict[str, str]]] = None,
    http_client: Optional[httpx.AsyncClient] = None,
) -> Dict[str, Any]:
    """Segue redirecionamentos com proteção anti-SSRF e extrai Raio-X permanente do funil."""
    current_url = validate_safe_webhook_url(destination_url)
    if not current_url:
        raise ValueError("URL de destino do funil inválida ou bloqueada pela proteção anti-SSRF.")

    headers = {
        "User-Agent": (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
        ),
        "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
    }

    redirect_chain: List[str] = [current_url]
    resp: Optional[httpx.Response] = None

    own_client = http_client is None
    client = http_client or httpx.AsyncClient(timeout=15.0, follow_redirects=False)
    try:
        for _ in range(MAX_REDIRECTS + 1):
            resp = await client.get(current_url, headers=headers, timeout=15.0)
            if resp.status_code in (301, 302, 303, 307, 308) and resp.headers.get("location"):
                next_raw = urljoin(current_url, resp.headers["location"].strip())
                safe_next = validate_safe_webhook_url(next_raw)
                if not safe_next:
                    raise ValueError("Redirecionamento bloqueado pela proteção anti-SSRF.")
                current_url = safe_next
                if current_url not in redirect_chain:
                    redirect_chain.append(current_url)
                continue
            break
    finally:
        if own_client:
            await client.aclose()

    if resp is None:
        raise RuntimeError("Nenhuma resposta recebida da página do funil.")

    raw_bytes = resp.content[:MAX_HTML_BYTES]
    html_text = raw_bytes.decode("utf-8", errors="replace")

    snapshot = _extract_funnel_from_html(
        html=html_text,
        original_url=destination_url,
        final_url=current_url,
        redirect_chain=redirect_chain,
        http_status=resp.status_code,
        existing_custom_steps=existing_custom_steps,
    )
    logger.info(
        "Snapshot de funil capturado: url=%s status=%d tools=%d checkouts=%d",
        current_url,
        resp.status_code,
        len(snapshot["detected_tools"]),
        len(snapshot["checkout_links"]),
    )
    return snapshot
