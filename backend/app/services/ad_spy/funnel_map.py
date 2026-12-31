import json
import logging
import math
import re
from typing import Any, Dict, List, Optional

import httpx
from sqlalchemy.orm import Session

from app.core.timezone import now_business
from app.models import SpyProviderSetting, SpySavedAd
from app.services.ad_spy.ai_analyzer import (
    AiConfigError,
    _call_openai,
    _check_and_acquire_user_slot,
    _release_user_slot,
    get_effective_openai_api_key,
    resolve_ai_model,
)
from app.services.ad_spy.funnel_capture import capture_funnel_snapshot

logger = logging.getLogger(__name__)

VALID_NODE_TYPES = {
    "ad",
    "presell",
    "quiz",
    "vsl",
    "checkout",
    "order_bump",
    "upsell",
    "downsell",
    "thankyou",
    "other",
}


def _clean_url(value: Any) -> Optional[str]:
    if not value or not isinstance(value, str):
        return None
    v = value.strip()
    if not v.lower().startswith(("http://", "https://")):
        return None
    return v[:2000]


def _clean_str_list(raw: Any, max_items: int = 8, max_len: int = 160) -> List[str]:
    if not isinstance(raw, list):
        return []
    out: List[str] = []
    for item in raw:
        text = str(item or "").strip()
        if text:
            out.append(text[:max_len])
        if len(out) >= max_items:
            break
    return out


def validate_and_normalize_funnel_map(raw_map: Dict[str, Any]) -> Dict[str, Any]:
    """Valida e padroniza um JSON de Mapa Mental / Árvore de Decisão de Funil."""
    if not isinstance(raw_map, dict):
        raise ValueError("O mapa do funil deve ser um objeto JSON válido.")

    raw_nodes = raw_map.get("nodes")
    if not isinstance(raw_nodes, list) or len(raw_nodes) == 0:
        raise ValueError("O mapa do funil precisa conter ao menos 1 etapa na lista 'nodes'.")
    if len(raw_nodes) > 40:
        raise ValueError("O mapa do funil suporta no máximo 40 etapas.")

    nodes: List[Dict[str, Any]] = []
    seen_ids: set[str] = set()
    for idx, item in enumerate(raw_nodes):
        if not isinstance(item, dict):
            continue
        node_id = str(item.get("id") or f"n{idx + 1}").strip()[:40]
        if not node_id or node_id in seen_ids:
            node_id = f"n{idx + 1}"
        seen_ids.add(node_id)

        title = str(item.get("title") or "").strip()[:160]
        if not title:
            raise ValueError(f"A etapa #{idx + 1} precisa de um título ('title').")

        node_type = str(item.get("type") or "other").strip().lower()
        if node_type not in VALID_NODE_TYPES:
            node_type = "other"

        parent_id = str(item.get("parent_id") or "").strip()[:40] or None
        if parent_id == node_id:
            parent_id = None

        nodes.append(
            {
                "id": node_id,
                "parent_id": parent_id,
                "branch_label": str(item.get("branch_label") or "").strip()[:80] or None,
                "type": node_type,
                "title": title,
                "url": _clean_url(item.get("url")),
                "price": str(item.get("price") or "").strip()[:80] or None,
                "summary": str(item.get("summary") or "").strip()[:1200] or None,
                "triggers": _clean_str_list(item.get("triggers")),
                "objections": _clean_str_list(item.get("objections")),
                "modeling_tip": str(item.get("modeling_tip") or "").strip()[:600] or None,
            }
        )

    if not nodes:
        raise ValueError("Nenhuma etapa válida encontrada em 'nodes'.")

    return {
        "title": str(raw_map.get("title") or "Mapa Completo do Funil").strip()[:180],
        "summary": str(raw_map.get("summary") or "").strip()[:1200] or None,
        "generated_by": str(raw_map.get("generated_by") or "mcp").strip()[:60],
        "updated_at": now_business().isoformat(),
        "nodes": nodes,
    }


def save_funnel_map_to_ad(
    db: Session,
    *,
    ad_id: int,
    raw_map: Dict[str, Any],
    apply_to_advertiser: bool = False,
) -> Dict[str, Any]:
    """Salva o Mapa Mental / Árvore de Decisão dentro de funnel_snapshot_json['funnel_map']."""
    ad = db.query(SpySavedAd).filter(SpySavedAd.id == ad_id).first()
    if not ad:
        raise LookupError(f"Anúncio salvo id={ad_id} não encontrado na coleção.")

    normalized = validate_and_normalize_funnel_map(raw_map)
    targets = [ad]
    if apply_to_advertiser and ad.page_name:
        norm_page = ad.page_name.strip().lower()
        siblings = (
            db.query(SpySavedAd)
            .filter(SpySavedAd.id != ad.id)
            .all()
        )
        targets.extend(
            s for s in siblings if (s.page_name or "").strip().lower() == norm_page
        )

    now_dt = now_business()
    for target in targets:
        snap = dict(target.funnel_snapshot_json or {})
        snap["funnel_map"] = normalized
        if "original_url" not in snap and target.destination_url:
            snap["original_url"] = target.destination_url
        target.funnel_snapshot_json = snap
        target.updated_at = now_dt

    db.commit()
    db.refresh(ad)
    logger.info(
        "Mapa do Funil salvo via %s para anúncio id=%s (etapas=%d, replicado=%d).",
        normalized["generated_by"],
        ad.id,
        len(normalized["nodes"]),
        len(targets),
    )
    return {
        "ad_id": ad.id,
        "page_name": ad.page_name,
        "updated_ads_count": len(targets),
        "funnel_map": normalized,
        "funnel_snapshot": ad.funnel_snapshot_json,
    }


def list_spy_ads_for_mcp(
    db: Session,
    *,
    search: Optional[str] = None,
    page: int = 1,
    limit: int = 20,
) -> Dict[str, Any]:
    page = max(1, page)
    limit = min(max(1, limit), 50)
    q = db.query(SpySavedAd)
    if search and search.strip():
        like = f"%{search.strip()}%"
        q = q.filter(
            SpySavedAd.page_name.ilike(like)
            | SpySavedAd.headline.ilike(like)
            | SpySavedAd.ad_copy.ilike(like)
        )
    total = q.count()
    total_pages = max(1, math.ceil(total / limit)) if total > 0 else 1
    rows = (
        q.order_by(SpySavedAd.created_at.desc(), SpySavedAd.id.desc())
        .offset((page - 1) * limit)
        .limit(limit)
        .all()
    )
    return {
        "items": [
            {
                "id": r.id,
                "page_name": r.page_name,
                "headline": r.headline,
                "media_type": r.media_type,
                "funnel_type": r.funnel_type,
                "scale_status": r.scale_status,
                "active_days": int(r.active_days or 0),
                "destination_url": r.destination_url,
                "has_transcript": bool(r.transcript_json),
                "has_funnel_map": bool(
                    isinstance(r.funnel_snapshot_json, dict)
                    and r.funnel_snapshot_json.get("funnel_map")
                ),
            }
            for r in rows
        ],
        "total": total,
        "page": page,
        "limit": limit,
        "total_pages": total_pages,
    }


def get_spy_ad_details_for_mcp(db: Session, *, ad_id: int) -> Dict[str, Any]:
    ad = db.query(SpySavedAd).filter(SpySavedAd.id == ad_id).first()
    if not ad:
        raise LookupError(f"Anúncio salvo id={ad_id} não encontrado na coleção.")
    return {
        "id": ad.id,
        "page_name": ad.page_name,
        "page_url": ad.page_url,
        "ad_library_url": ad.ad_library_url,
        "media_type": ad.media_type,
        "headline": ad.headline,
        "ad_copy": ad.ad_copy,
        "cta_text": ad.cta_text,
        "destination_url": ad.destination_url,
        "funnel_type": ad.funnel_type,
        "active_days": int(ad.active_days or 0),
        "variations_count": int(ad.variations_count or 1),
        "scale_status": ad.scale_status,
        "notes": ad.notes,
        "transcript": ad.transcript_json,
        "funnel_snapshot": ad.funnel_snapshot_json,
    }


def _extract_json_object(raw_text: str) -> Dict[str, Any]:
    cleaned = (raw_text or "").strip()
    fence = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", cleaned, flags=re.DOTALL)
    if fence:
        cleaned = fence.group(1)
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end != -1 and end > start:
        cleaned = cleaned[start : end + 1]
    data = json.loads(cleaned)
    if not isinstance(data, dict):
        raise ValueError("Resposta da IA não retornou um objeto JSON válido.")
    return data


async def generate_funnel_map_with_ai(
    db: Session,
    *,
    user_id: int,
    ad: SpySavedAd,
    cfg: SpyProviderSetting,
    apply_to_advertiser: bool = True,
    http_client: Optional[httpx.AsyncClient] = None,
) -> Dict[str, Any]:
    """Rastreia a página de destino (+ checkout se existir) e gera a Árvore de Decisão via OpenAI."""
    api_key = get_effective_openai_api_key()
    if not api_key:
        raise AiConfigError(
            "Chave OPENAI_API_KEY não configurada no arquivo .env do servidor."
        )

    _check_and_acquire_user_slot(user_id)
    try:
        snapshot = dict(ad.funnel_snapshot_json or {})
        if ad.destination_url and not snapshot.get("text_excerpt"):
            try:
                captured = await capture_funnel_snapshot(
                    ad.destination_url,
                    existing_custom_steps=snapshot.get("custom_steps") or [],
                    http_client=http_client,
                )
                if snapshot.get("funnel_map"):
                    captured["funnel_map"] = snapshot["funnel_map"]
                snapshot = captured
                ad.funnel_snapshot_json = snapshot
                db.commit()
            except Exception as exc:
                logger.warning("Não foi possível capturar página principal do funil id=%s: %s", ad.id, exc)

        second_stage_info = ""
        checkout_links = snapshot.get("checkout_links") or []
        final_url = (snapshot.get("final_url") or "").strip()
        # Prioriza links de pagamento (Hotmart/Kiwify/Kirvano/etc.) sobre WhatsApp
        payment_links = [
            u.strip()
            for u in checkout_links
            if isinstance(u, str)
            and u.strip()
            and u.strip() != final_url
            and "wa.me" not in u.lower()
            and "whatsapp.com" not in u.lower()
        ]
        all_order_bumps: List[str] = list(snapshot.get("detected_order_bumps") or [])
        for next_url in payment_links[:2]:
            try:
                step2 = await capture_funnel_snapshot(next_url, http_client=http_client)
                for ob in step2.get("detected_order_bumps") or []:
                    if ob not in all_order_bumps:
                        all_order_bumps.append(ob)
                second_stage_info += (
                    f"\n--- ETAPA 2 / CHECKOUT DETECTADO ({next_url}) ---\n"
                    f"Título: {step2.get('title') or '(sem título)'}\n"
                    f"Preços no checkout: {', '.join(step2.get('detected_prices') or []) or 'não detectados'}\n"
                    f"Order Bumps detectados no JSON do checkout: {', '.join(step2.get('detected_order_bumps') or []) or 'nenhum explícito no HTML estático'}\n"
                    f"Trecho do checkout: {str(step2.get('text_excerpt') or '')[:3000]}\n"
                )
            except Exception:
                second_stage_info += f"\nLink de checkout detectado na página: {next_url}\n"

        transcript_text = ""
        if isinstance(ad.transcript_json, dict):
            transcript_text = str(ad.transcript_json.get("full_transcript") or "").strip()[:1500]

        prompt = (
            "Você é um estrategista sênior de funis de vendas e tráfego pago (Meta Ads).\n"
            "Monte o RAIO-X COMPLETO EM ÁRVORE DE DECISÃO / MAPA MENTAL do funil deste anunciante.\n"
            "Responda EXCLUSIVAMENTE em JSON válido (em português do Brasil) com esta estrutura exata:\n"
            "{\n"
            '  "title": "Funil Completo — Nome do Anunciante",\n'
            '  "summary": "Resumo estratégico em 2 frases de como esse funil converte",\n'
            '  "nodes": [\n'
            "    {\n"
            '      "id": "n1",\n'
            '      "parent_id": null,\n'
            '      "branch_label": null,\n'
            '      "type": "ad | presell | quiz | vsl | checkout | order_bump | upsell | downsell | thankyou | other",\n'
            '      "title": "Nome claro da etapa",\n'
            '      "url": "https://... ou null",\n'
            '      "price": "R$ XX,XX ou null",\n'
            '      "summary": "O que acontece nesta etapa, promessa e estrutura",\n'
            '      "triggers": ["Gatilho 1", "Gatilho 2"],\n'
            '      "objections": ["Objeção quebrada 1"],\n'
            '      "modeling_tip": "Como modelar esta etapa para o nosso funil"\n'
            "    }\n"
            "  ]\n"
            "}\n"
            "REGRAS IMPORTANTES:\n"
            "- Crie de 3 a 12 etapas conectadas por parent_id.\n"
            "- Se houver MÚLTIPLOS Order Bumps no checkout, crie 1 nó separado do tipo 'order_bump' para CADA Order Bump encontrado (todos com parent_id apontando para o nó do checkout, para aparecerem lado a lado).\n"
            "- Não omita nenhum Order Bump, combo ou oferta complementar detectada nos dados abaixo.\n\n"
            f"Anunciante: {ad.page_name}\n"
            f"Tipo de funil detectado: {ad.funnel_type} | Escala: {ad.scale_status} ({ad.active_days}d)\n"
            f"Headline do anúncio: {ad.headline or '(não informada)'}\n"
            f"Copy do anúncio:\n{(ad.ad_copy or '')[:1500]}\n"
            + (f"Transcrição do vídeo:\n{transcript_text}\n" if transcript_text else "")
            + "\n--- PÁGINA DE DESTINO CAPTURADA ---\n"
            f"URL Final: {snapshot.get('final_url') or ad.destination_url or '(não informada)'}\n"
            f"Título: {snapshot.get('title') or '(sem título)'}\n"
            f"Tecnologias: {', '.join(snapshot.get('detected_tools') or []) or 'nenhuma'}\n"
            f"Preços detectados: {', '.join(snapshot.get('detected_prices') or []) or 'nenhum'}\n"
            f"Order Bumps detectados: {', '.join(all_order_bumps) or 'nenhum no HTML estático'}\n"
            f"Headings: {' | '.join(snapshot.get('headings') or [])[:600]}\n"
            f"Texto da página:\n{str(snapshot.get('text_excerpt') or '')[:3200]}\n"
            + second_stage_info
        )

        model_used = resolve_ai_model("openai", getattr(cfg, "ai_model", None))
        raw = await _call_openai(api_key, model_used, prompt, http_client=http_client)
        parsed = _extract_json_object(raw)
        parsed["generated_by"] = f"openai:{model_used}"
        return save_funnel_map_to_ad(
            db,
            ad_id=ad.id,
            raw_map=parsed,
            apply_to_advertiser=apply_to_advertiser,
        )
    finally:
        _release_user_slot(user_id)
