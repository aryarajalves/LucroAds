import hmac
import logging
import re
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from typing import Any, Dict, Optional, Tuple
from urllib.parse import parse_qs

from sqlalchemy import case, func
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.timezone import get_business_tz, now_business
from app.models import AdCampaign, AdCreative, AdSet, IntegrationConfig, Order, Product

logger = logging.getLogger(__name__)

# Mapeamento de eventos oficiais Hotmart Webhook v2 para status interno
HOTMART_EVENT_STATUS_MAP: Dict[str, str] = {
    "PURCHASE_APPROVED": "approved",
    "PURCHASE_COMPLETE": "approved",
    "PURCHASE_BILLET_PRINTED": "pending",
    "PURCHASE_DELAYED": "pending",
    "PURCHASE_PROTEST": "pending",
    "PURCHASE_REFUNDED": "refunded",
    "PURCHASE_CHARGEBACK": "chargeback",
    "PURCHASE_CANCELED": "canceled",
    "PURCHASE_EXPIRED": "canceled",
}

# Prioridade de estado para impedir regressão em eventos fora de ordem
# (ex.: boleto impresso chegando depois de compra já aprovada ou reembolsada)
STATUS_PRIORITY: Dict[str, int] = {
    "pending": 1,
    "canceled": 2,
    "approved": 3,
    "refunded": 4,
    "chargeback": 4,
}


def get_effective_hotmart_hottok(db: Session) -> str:
    settings = get_settings()
    cfg = db.query(IntegrationConfig).filter(IntegrationConfig.platform == "hotmart").first()
    cfg_data = (cfg.config_json or {}) if cfg else {}
    return (cfg_data.get("hottok") or settings.hotmart_hottok or "").strip()


def validate_hotmart_hottok(db: Session, provided_hottok: Optional[str]) -> bool:
    expected = get_effective_hotmart_hottok(db)
    if not expected:
        return False
    if not provided_hottok:
        return False
    return hmac.compare_digest(expected, provided_hottok.strip())


def _money_to_cents(value: Any) -> int:
    if value is None or value == "":
        return 0
    try:
        dec = Decimal(str(value))
        return int((dec * 100).quantize(Decimal("1")))
    except (InvalidOperation, ValueError):
        return 0


def _extract_id_and_name(raw_value: Optional[str]) -> Tuple[Optional[str], Optional[str]]:
    """Extrai (external_id, nome) de strings no padrão '{{campaign.name}}|{{campaign.id}}'."""
    if not raw_value:
        return None, None
    cleaned = raw_value.strip()
    if "|" in cleaned:
        parts = cleaned.rsplit("|", 1)
        left, right = parts[0].strip(), parts[1].strip()
        if right.isdigit():
            return right, left
    if cleaned.isdigit():
        return cleaned, None
    return None, cleaned


def _parse_utms_from_tracking(tracking: Dict[str, Any]) -> Dict[str, Optional[str]]:
    """Extrai UTMs de campos diretos ou codificados dentro de sck/src da Hotmart."""
    utms: Dict[str, Optional[str]] = {
        "utm_source": tracking.get("utm_source") or tracking.get("source"),
        "utm_medium": tracking.get("utm_medium"),
        "utm_campaign": tracking.get("utm_campaign"),
        "utm_content": tracking.get("utm_content"),
        "utm_term": tracking.get("utm_term"),
        "sck": tracking.get("source_sck") or tracking.get("sck"),
        "src": tracking.get("src"),
    }

    # Caso sck venha como query string (ex.: utm_source=FB&utm_campaign=Camp|123)
    for raw_field in (utms["sck"], utms["src"]):
        if not raw_field:
            continue
        if "=" in raw_field:
            parsed = parse_qs(raw_field, keep_blank_values=False)
            for key in ("utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"):
                if not utms[key] and parsed.get(key):
                    utms[key] = parsed[key][0]
        elif "|" in raw_field and not utms["utm_campaign"]:
            # Formato posicional comum: source|campaign|medium|content|term
            parts = [p.strip() for p in raw_field.split("|")]
            if len(parts) >= 2:
                utms["utm_source"] = utms["utm_source"] or parts[0]
                utms["utm_campaign"] = utms["utm_campaign"] or parts[1]
            if len(parts) >= 3:
                utms["utm_medium"] = utms["utm_medium"] or parts[2]
            if len(parts) >= 4:
                utms["utm_content"] = utms["utm_content"] or parts[3]
            if len(parts) >= 5:
                utms["utm_term"] = utms["utm_term"] or parts[4]

    return utms


def _parse_timestamp_sp(raw_ts: Any) -> datetime:
    tz_sp = get_business_tz()
    if raw_ts is None:
        return now_business()
    if isinstance(raw_ts, (int, float)):
        # Hotmart envia epoch em milissegundos ou segundos
        seconds = raw_ts / 1000.0 if raw_ts > 10_000_000_000 else float(raw_ts)
        return datetime.fromtimestamp(seconds, tz=timezone.utc).astimezone(tz_sp)
    if isinstance(raw_ts, str):
        try:
            dt = datetime.fromisoformat(raw_ts.replace("Z", "+00:00"))
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return dt.astimezone(tz_sp)
        except ValueError:
            return now_business()
    return now_business()


def _find_ad_match(
    db: Session,
    ext_id: Optional[str],
    name: Optional[str],
) -> Optional[AdCreative]:
    active_first = case((AdCreative.status == "ACTIVE", 0), else_=1)
    if ext_id:
        obj = db.query(AdCreative).filter(AdCreative.external_id == ext_id).first()
        if obj:
            return obj
    if name:
        return (
            db.query(AdCreative)
            .filter(func.lower(AdCreative.name) == name.lower())
            .order_by(active_first.asc(), AdCreative.id.desc())
            .first()
        )
    return None


def _find_adset_match(
    db: Session,
    ext_id: Optional[str],
    name: Optional[str],
) -> Optional[AdSet]:
    active_first = case((AdSet.status == "ACTIVE", 0), else_=1)
    if ext_id:
        obj = db.query(AdSet).filter(AdSet.external_id == ext_id).first()
        if obj:
            return obj
    if name:
        return (
            db.query(AdSet)
            .filter(func.lower(AdSet.name) == name.lower())
            .order_by(active_first.asc(), AdSet.id.desc())
            .first()
        )
    return None


def _find_campaign_match(
    db: Session,
    ext_id: Optional[str],
    name: Optional[str],
) -> Optional[AdCampaign]:
    active_first = case((AdCampaign.status == "ACTIVE", 0), else_=1)
    if ext_id:
        obj = db.query(AdCampaign).filter(AdCampaign.external_id == ext_id).first()
        if obj:
            return obj
    if name:
        return (
            db.query(AdCampaign)
            .filter(func.lower(AdCampaign.name) == name.lower())
            .order_by(active_first.asc(), AdCampaign.id.desc())
            .first()
        )
    return None


def _attribute_order_to_ads(
    db: Session,
    utms: Dict[str, Optional[str]],
) -> Tuple[Optional[int], Optional[int], Optional[int], Optional[int]]:
    """Vincula pedido a (account_id, campaign_id, ad_set_id, ad_id) via UTMs ou sck/src simples."""
    ad_ext_id, ad_name = _extract_id_and_name(utms.get("utm_content"))
    adset_ext_id, adset_name = _extract_id_and_name(utms.get("utm_medium"))
    camp_ext_id, camp_name = _extract_id_and_name(utms.get("utm_campaign"))

    # 1. Tenta match estruturado (Anúncio -> Conjunto -> Campanha)
    ad_obj = _find_ad_match(db, ad_ext_id, ad_name)
    if ad_obj:
        return ad_obj.ad_account_id, ad_obj.campaign_id, ad_obj.ad_set_id, ad_obj.id

    adset_obj = _find_adset_match(db, adset_ext_id, adset_name)
    if adset_obj:
        return adset_obj.ad_account_id, adset_obj.campaign_id, adset_obj.id, None

    camp_obj = _find_campaign_match(db, camp_ext_id, camp_name)
    if camp_obj:
        return camp_obj.ad_account_id, camp_obj.id, None, None

    # 2. Fallback: sck / src simples (ex.: Hotmart origin.sck = nome exato do anúncio/conjunto/campanha)
    for raw_tag in (utms.get("sck"), utms.get("src")):
        if not raw_tag or not raw_tag.strip():
            continue
        raw_ext_id, raw_name = _extract_id_and_name(raw_tag)

        ad_fb = _find_ad_match(db, raw_ext_id, raw_name)
        if ad_fb:
            return ad_fb.ad_account_id, ad_fb.campaign_id, ad_fb.ad_set_id, ad_fb.id

        adset_fb = _find_adset_match(db, raw_ext_id, raw_name)
        if adset_fb:
            return adset_fb.ad_account_id, adset_fb.campaign_id, adset_fb.id, None

        camp_fb = _find_campaign_match(db, raw_ext_id, raw_name)
        if camp_fb:
            return camp_fb.ad_account_id, camp_fb.id, None, None

    return None, None, None, None


def reattribute_unlinked_orders(db: Session) -> int:
    """Reprocessa pedidos ainda sem atribuição de campanha usando UTMs e sck/src salvos."""
    unlinked = (
        db.query(Order)
        .filter(Order.attributed_campaign_id.is_(None))
        .all()
    )
    updated = 0
    for order in unlinked:
        if not any((order.utm_content, order.utm_medium, order.utm_campaign, order.sck, order.src)):
            continue
        utms = _parse_utms_from_tracking(
            {
                "utm_source": order.utm_source,
                "utm_medium": order.utm_medium,
                "utm_campaign": order.utm_campaign,
                "utm_content": order.utm_content,
                "utm_term": order.utm_term,
                "sck": order.sck,
                "src": order.src,
            }
        )
        acc_id, camp_id, adset_id, ad_id = _attribute_order_to_ads(db, utms)
        if camp_id:
            order.attributed_account_id = acc_id
            order.attributed_campaign_id = camp_id
            order.attributed_ad_set_id = adset_id
            order.attributed_ad_id = ad_id
            updated += 1

    if updated > 0:
        db.commit()
        logger.info("Reatribuição automática vinculou %d pedido(s) a campanhas da Meta Ads.", updated)
    return updated


_HOTMART_BUNDLE_RE = re.compile(r"^(.+?)C(\d+)$", re.IGNORECASE)


def _classify_hotmart_order_bump(
    tx_id: str,
    order_bump_obj: Dict[str, Any],
) -> Tuple[bool, Optional[str]]:
    """Classifica se a transação Hotmart é Order Bump e resolve o parent_transaction_id.

    Na Hotmart v2.0.0, compras com Order Bump recebem sufixos C1 (produto principal)
    e C2/C3/C4... (Order Bumps), mas o payload da C1 também pode vir com
    `order_bump.is_order_bump=true` e `parent_purchase_transaction` sem o sufixo C1.
    """
    parent_tx_raw = str(order_bump_obj.get("parent_purchase_transaction") or "").strip()
    match = _HOTMART_BUNDLE_RE.match(tx_id)
    if match:
        base_tx = match.group(1)
        bundle_idx = int(match.group(2))
        if bundle_idx == 1:
            # C1 é sempre o produto principal, nunca Order Bump
            return False, None
        # C2, C3, C4... são sempre Order Bumps vinculados ao C1
        if parent_tx_raw and parent_tx_raw.upper().endswith("C1") and parent_tx_raw != tx_id:
            parent_tx_id = parent_tx_raw[:128]
        else:
            parent_tx_id = f"{base_tx}C1"[:128]
        return True, parent_tx_id

    # Sem sufixo C1/C2+: na Hotmart v2.0.0, o produto principal vem com
    # parent_purchase_transaction == tx_id (ou vazio) mesmo com is_order_bump=true.
    # Apenas o Order Bump real traz parent_purchase_transaction apontando para outra transação.
    if parent_tx_raw and parent_tx_raw != tx_id:
        return True, parent_tx_raw[:128]
    return False, None


def process_hotmart_event(db: Session, payload: Dict[str, Any]) -> Order:
    """Processa evento Webhook Hotmart de forma idempotente e resiliente a eventos fora de ordem."""
    event_name = str(payload.get("event") or "PURCHASE_APPROVED").upper().strip()
    incoming_status = HOTMART_EVENT_STATUS_MAP.get(event_name, "pending")

    data = payload.get("data") or {}
    purchase = data.get("purchase") or {}
    product_data = data.get("product") or {}
    buyer = data.get("buyer") or {}
    origin = purchase.get("origin") or data.get("origin") or {}

    tx_id = str(purchase.get("transaction") or payload.get("transaction") or "").strip()
    if not tx_id:
        raise ValueError("Transação Hotmart ausente no payload (data.purchase.transaction).")

    # Produto
    prod_ext_id = str(product_data.get("id") or "unknown").strip()
    prod_name = str(product_data.get("name") or "Produto Hotmart").strip()[:255]
    product = (
        db.query(Product)
        .filter(Product.platform == "hotmart", Product.external_id == prod_ext_id)
        .first()
    )
    if not product:
        product = Product(platform="hotmart", external_id=prod_ext_id, name=prod_name)
        db.add(product)
        db.flush()
    elif product.name != prod_name:
        product.name = prod_name

    # Valores financeiros
    price_obj = purchase.get("price") or {}
    full_price_obj = purchase.get("full_price") or price_obj
    gross_cents = _money_to_cents(full_price_obj.get("value") or price_obj.get("value"))

    # Comissão do produtor e taxa exata da Hotmart (MARKETPLACE) quando disponíveis
    commissions = data.get("commissions") or []
    producer_net_cents = 0
    marketplace_fee_cents = 0
    for comm in commissions:
        src_upper = str(comm.get("source", "")).upper()
        if src_upper in ("PRODUCER", "COPRODUCER"):
            producer_net_cents += _money_to_cents(comm.get("value"))
        elif src_upper == "MARKETPLACE":
            marketplace_fee_cents += _money_to_cents(comm.get("value"))

    net_cents = producer_net_cents if producer_net_cents > 0 else max(gross_cents - marketplace_fee_cents, 0)
    fee_cents = max(gross_cents - net_cents, 0)
    currency = str(price_obj.get("currency_value") or "BRL")[:10]

    # Identificação de Order Bump (Hotmart data.purchase.order_bump + regra de sufixo C1/C2+)
    order_bump_obj = purchase.get("order_bump") if isinstance(purchase.get("order_bump"), dict) else {}
    is_order_bump, parent_tx_id = _classify_hotmart_order_bump(tx_id, order_bump_obj)

    # UTMs e atribuição
    tracking_input: Dict[str, Any] = {}
    tracking_input.update(origin if isinstance(origin, dict) else {})
    if isinstance(purchase.get("tracking"), dict):
        tracking_input.update(purchase["tracking"])
    if isinstance(data.get("tracking"), dict):
        tracking_input.update(data["tracking"])
    utms = _parse_utms_from_tracking(tracking_input)

    acc_id, camp_id, adset_id, ad_id = _attribute_order_to_ads(db, utms)

    # Se o Order Bump veio sem UTMs/sck, herda a atribuição da venda principal (parent_transaction_id)
    if not camp_id and parent_tx_id:
        candidate_parents = [parent_tx_id]
        if not parent_tx_id.upper().endswith("C1"):
            candidate_parents.append(f"{parent_tx_id}C1")
        parent_order = (
            db.query(Order)
            .filter(Order.platform == "hotmart", Order.external_transaction_id.in_(candidate_parents))
            .first()
        )
        if parent_order and parent_order.attributed_campaign_id:
            acc_id = parent_order.attributed_account_id
            camp_id = parent_order.attributed_campaign_id
            adset_id = parent_order.attributed_ad_set_id
            ad_id = parent_order.attributed_ad_id

    ordered_at = _parse_timestamp_sp(purchase.get("order_date") or payload.get("creation_date"))
    approved_at = (
        _parse_timestamp_sp(purchase.get("approved_date"))
        if purchase.get("approved_date")
        else (ordered_at if incoming_status == "approved" else None)
    )

    order = (
        db.query(Order)
        .filter(Order.platform == "hotmart", Order.external_transaction_id == tx_id)
        .first()
    )

    if not order:
        order = Order(
            platform="hotmart",
            external_transaction_id=tx_id,
            product_id=product.id,
            product_name=prod_name,
            buyer_name=(buyer.get("name") or "")[:255] or None,
            buyer_email=(buyer.get("email") or "")[:255] or None,
            status=incoming_status,
            gross_amount_cents=gross_cents,
            net_amount_cents=net_cents,
            platform_fee_cents=fee_cents,
            marketplace_fee_cents=marketplace_fee_cents,
            currency=currency,
            is_order_bump=is_order_bump,
            parent_transaction_id=parent_tx_id,
            utm_source=utms["utm_source"],
            utm_medium=utms["utm_medium"],
            utm_campaign=utms["utm_campaign"],
            utm_content=utms["utm_content"],
            utm_term=utms["utm_term"],
            sck=utms["sck"],
            src=utms["src"],
            attributed_account_id=acc_id,
            attributed_campaign_id=camp_id,
            attributed_ad_set_id=adset_id,
            attributed_ad_id=ad_id,
            order_date=ordered_at.date(),
            ordered_at=ordered_at,
            approved_at=approved_at,
            refunded_at=now_business() if incoming_status in ("refunded", "chargeback") else None,
            raw_event_type=event_name,
        )
        db.add(order)
    else:
        # Proteção contra eventos fora de ordem: nunca regride prioridade de status
        current_prio = STATUS_PRIORITY.get(order.status, 0)
        incoming_prio = STATUS_PRIORITY.get(incoming_status, 0)
        if incoming_prio >= current_prio:
            order.status = incoming_status
            order.raw_event_type = event_name
            if incoming_status == "approved" and not order.approved_at:
                order.approved_at = approved_at or now_business()
            if incoming_status in ("refunded", "chargeback") and not order.refunded_at:
                order.refunded_at = now_business()
        else:
            logger.info(
                "Ignorando regressão de status Hotmart tx=%s (%s -> %s fora de ordem).",
                tx_id,
                order.status,
                incoming_status,
            )

        # Atualiza atribuição se antes estava vazia
        if not order.attributed_campaign_id and camp_id:
            order.attributed_account_id = acc_id
            order.attributed_campaign_id = camp_id
            order.attributed_ad_set_id = adset_id
            order.attributed_ad_id = ad_id
        if order.is_order_bump != is_order_bump:
            order.is_order_bump = is_order_bump
        if not is_order_bump:
            order.parent_transaction_id = None
        elif parent_tx_id and not order.parent_transaction_id:
            order.parent_transaction_id = parent_tx_id
        if marketplace_fee_cents > 0 and order.marketplace_fee_cents != marketplace_fee_cents:
            order.marketplace_fee_cents = marketplace_fee_cents

    # Atualiza status da integração Hotmart
    cfg = db.query(IntegrationConfig).filter(IntegrationConfig.platform == "hotmart").first()
    if cfg:
        cfg.is_connected = True
        cfg.last_sync_at = now_business()
        cfg.last_error = None

    db.commit()
    db.refresh(order)
    logger.info(
        "Evento Hotmart processado com sucesso: tx=%s evento=%s status=%s",
        tx_id,
        event_name,
        order.status,
    )
    return order
