import logging
import re
from datetime import date, timedelta
from decimal import Decimal, InvalidOperation
from typing import Any, Dict, List, Optional, Tuple

import httpx
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.timezone import now_business, today_business
from app.models import (
    AdAccount,
    AdCampaign,
    AdCreative,
    AdMetricDaily,
    AdSet,
    IntegrationConfig,
)
from app.services.hotmart_webhook import reattribute_unlinked_orders

logger = logging.getLogger(__name__)


def _to_cents(value: Any) -> int:
    if value is None or value == "":
        return 0
    try:
        dec = Decimal(str(value))
        return int((dec * 100).quantize(Decimal("1")))
    except (InvalidOperation, ValueError):
        return 0


def _budget_to_cents(value: Any) -> int:
    """Na Meta API, daily_budget e lifetime_budget já vêm em centavos (string inteira)."""
    if value is None or value == "":
        return 0
    try:
        return int(Decimal(str(value)))
    except (InvalidOperation, ValueError):
        return 0


def _extract_action_count(actions: Any, priority_types: Tuple[str, ...]) -> int:
    """Extrai contagem de uma ação da lista `actions` da Meta sem duplicar variantes omni_*."""
    if not isinstance(actions, list):
        return 0
    by_type: Dict[str, int] = {}
    for entry in actions:
        if not isinstance(entry, dict):
            continue
        action_type = str(entry.get("action_type") or "").strip()
        if not action_type:
            continue
        try:
            val = int(Decimal(str(entry.get("value") or 0)))
        except (InvalidOperation, ValueError):
            val = 0
        by_type[action_type] = val
    for target in priority_types:
        if target in by_type:
            return by_type[target]
    return 0


def infer_campaign_category(objective: Optional[str], name: str = "") -> str:
    """Classifica automaticamente a campanha como sales, leads ou content pelo objetivo/nome."""
    obj = (objective or "").upper()
    low_name = (name or "").lower()

    if any(k in obj for k in ("LEAD",)):
        return "leads"
    if any(
        k in obj
        for k in (
            "AWARENESS",
            "REACH",
            "ENGAGEMENT",
            "TRAFFIC",
            "VIDEO_VIEWS",
            "BRAND",
            "POST_ENGAGEMENT",
            "LINK_CLICKS",
        )
    ):
        return "content"
    if any(k in obj for k in ("SALES", "CONVERSIONS", "CATALOG_SALES")):
        return "sales"

    if any(k in low_name for k in ("distribui", "alcance", "engajamento", "seguidor", "branding", "conteudo", "conteúdo")):
        return "content"
    if any(k in low_name for k in ("lead", "capta", "cadastro")):
        return "leads"
    return "sales"


def get_effective_meta_credentials(db: Session) -> Tuple[str, List[str], str]:
    settings = get_settings()
    cfg = db.query(IntegrationConfig).filter(IntegrationConfig.platform == "meta").first()
    cfg_data = (cfg.config_json or {}) if cfg else {}
    api_version = settings.meta_api_version.strip() or "v21.0"

    if cfg_data.get("disabled"):
        return "", [], api_version

    token = (cfg_data.get("access_token") or settings.meta_access_token or "").strip()
    raw_accounts = (cfg_data.get("ad_account_ids") or settings.meta_ad_account_ids or "").strip()
    account_ids = [a.strip() for a in raw_accounts.split(",") if a.strip()]
    return token, account_ids, api_version


class MetaAdsSyncService:
    """Sincroniza contas, campanhas, conjuntos, anúncios e gastos diários da Meta Graph API."""

    def __init__(self, client: Optional[httpx.AsyncClient] = None):
        self._external_client = client

    async def _fetch_all_pages(
        self,
        client: httpx.AsyncClient,
        url: str,
        params: Dict[str, Any],
    ) -> List[Dict[str, Any]]:
        results: List[Dict[str, Any]] = []
        next_url: Optional[str] = url
        next_params: Optional[Dict[str, Any]] = params

        while next_url:
            resp = await client.get(next_url, params=next_params, timeout=30.0)
            if resp.status_code >= 400:
                try:
                    err_body = resp.json()
                    msg = err_body.get("error", {}).get("message") or resp.text
                except Exception:
                    msg = resp.text
                raise RuntimeError(f"Erro Meta API ({resp.status_code}): {msg}")

            payload = resp.json()
            results.extend(payload.get("data", []))
            next_url = payload.get("paging", {}).get("next")
            next_params = None  # URL 'next' já contém os query params

        return results

    async def sync_all(self, db: Session, days_back: int = 7) -> Dict[str, Any]:
        token, configured_ids, api_version = get_effective_meta_credentials(db)
        cfg = db.query(IntegrationConfig).filter(IntegrationConfig.platform == "meta").first()
        if not cfg:
            cfg = IntegrationConfig(platform="meta", is_connected=False, config_json={})
            db.add(cfg)
            db.flush()

        if not token:
            cfg.is_connected = False
            cfg.last_error = "Token de acesso da Meta não configurado."
            db.commit()
            return {
                "synced_accounts": 0,
                "synced_campaigns": 0,
                "synced_adsets": 0,
                "synced_ads": 0,
                "synced_metrics": 0,
                "errors": ["META_ACCESS_TOKEN não configurado."],
            }

        base_url = f"https://graph.facebook.com/{api_version}"
        end_dt = today_business()
        start_dt = end_dt - timedelta(days=max(days_back - 1, 0))

        summary: Dict[str, Any] = {
            "synced_accounts": 0,
            "synced_campaigns": 0,
            "synced_adsets": 0,
            "synced_ads": 0,
            "synced_metrics": 0,
            "errors": [],
        }

        own_client = self._external_client is None
        client = self._external_client or httpx.AsyncClient()
        try:
            # 1. Descobrir contas de anúncio
            raw_accounts: List[Dict[str, Any]] = []
            if configured_ids:
                for raw_id in configured_ids:
                    act_id = raw_id if raw_id.startswith("act_") else f"act_{raw_id}"
                    try:
                        resp = await client.get(
                            f"{base_url}/{act_id}",
                            params={
                                "fields": "id,name,currency,account_status,timezone_name",
                                "access_token": token,
                            },
                            timeout=30.0,
                        )
                        if resp.status_code >= 400:
                            summary["errors"].append(f"Conta {act_id}: HTTP {resp.status_code}")
                            continue
                        raw_accounts.append(resp.json())
                    except Exception as exc:
                        logger.error("Falha ao buscar conta Meta %s: %s", act_id, exc)
                        summary["errors"].append(f"Conta {act_id}: {exc}")
            else:
                raw_accounts = await self._fetch_all_pages(
                    client,
                    f"{base_url}/me/adaccounts",
                    {
                        "fields": "id,name,currency,account_status,timezone_name",
                        "limit": 100,
                        "access_token": token,
                    },
                )

            now_ts = now_business()

            # 2. Para cada conta, sincronizar hierarquia com isolamento de falha parcial
            for acc_data in raw_accounts:
                ext_acc_id = str(acc_data.get("id", "")).strip()
                if not ext_acc_id:
                    continue
                try:
                    status_code = acc_data.get("account_status", 1)
                    acc_status = "ACTIVE" if str(status_code) in ("1", "ACTIVE") else "PAUSED"
                    account = (
                        db.query(AdAccount)
                        .filter(AdAccount.platform == "meta", AdAccount.external_id == ext_acc_id)
                        .first()
                    )
                    if not account:
                        account = AdAccount(
                            platform="meta",
                            external_id=ext_acc_id,
                            name=acc_data.get("name") or ext_acc_id,
                        )
                        db.add(account)

                    account.name = acc_data.get("name") or ext_acc_id
                    account.currency = acc_data.get("currency") or "BRL"
                    account.status = acc_status
                    account.timezone_name = acc_data.get("timezone_name") or "America/Sao_Paulo"
                    account.last_sync_at = now_ts
                    db.flush()
                    summary["synced_accounts"] += 1

                    # Campanhas
                    campaigns_raw = await self._fetch_all_pages(
                        client,
                        f"{base_url}/{ext_acc_id}/campaigns",
                        {
                            "fields": "id,name,status,effective_status,objective,daily_budget,lifetime_budget",
                            "limit": 100,
                            "access_token": token,
                        },
                    )
                    campaign_map: Dict[str, AdCampaign] = {}
                    for c_data in campaigns_raw:
                        c_ext = str(c_data["id"])
                        camp = (
                            db.query(AdCampaign)
                            .filter(AdCampaign.platform == "meta", AdCampaign.external_id == c_ext)
                            .first()
                        )
                        is_new_camp = camp is None
                        if not camp:
                            camp = AdCampaign(
                                platform="meta",
                                ad_account_id=account.id,
                                external_id=c_ext,
                                name=c_data.get("name") or c_ext,
                            )
                            db.add(camp)
                        camp.ad_account_id = account.id
                        camp.name = c_data.get("name") or c_ext
                        camp.status = c_data.get("effective_status") or c_data.get("status") or "ACTIVE"
                        camp.objective = c_data.get("objective")
                        if is_new_camp:
                            camp.category = infer_campaign_category(camp.objective, camp.name)
                        camp.daily_budget_cents = _budget_to_cents(c_data.get("daily_budget"))
                        camp.lifetime_budget_cents = _budget_to_cents(c_data.get("lifetime_budget"))
                        camp.last_sync_at = now_ts
                        db.flush()
                        campaign_map[c_ext] = camp
                        summary["synced_campaigns"] += 1

                    # Conjuntos de anúncios (AdSets)
                    adsets_raw = await self._fetch_all_pages(
                        client,
                        f"{base_url}/{ext_acc_id}/adsets",
                        {
                            "fields": "id,name,campaign_id,status,effective_status,daily_budget,lifetime_budget",
                            "limit": 100,
                            "access_token": token,
                        },
                    )
                    adset_map: Dict[str, AdSet] = {}
                    for s_data in adsets_raw:
                        s_ext = str(s_data["id"])
                        c_ext = str(s_data.get("campaign_id", ""))
                        camp = campaign_map.get(c_ext)
                        if not camp:
                            continue
                        adset = (
                            db.query(AdSet)
                            .filter(AdSet.platform == "meta", AdSet.external_id == s_ext)
                            .first()
                        )
                        if not adset:
                            adset = AdSet(
                                platform="meta",
                                ad_account_id=account.id,
                                campaign_id=camp.id,
                                external_id=s_ext,
                                name=s_data.get("name") or s_ext,
                            )
                            db.add(adset)
                        adset.ad_account_id = account.id
                        adset.campaign_id = camp.id
                        adset.name = s_data.get("name") or s_ext
                        adset.status = s_data.get("effective_status") or s_data.get("status") or "ACTIVE"
                        adset.daily_budget_cents = _budget_to_cents(s_data.get("daily_budget"))
                        adset.lifetime_budget_cents = _budget_to_cents(s_data.get("lifetime_budget"))
                        adset.last_sync_at = now_ts
                        db.flush()
                        adset_map[s_ext] = adset
                        summary["synced_adsets"] += 1

                    # Anúncios (Ads)
                    ads_raw = await self._fetch_all_pages(
                        client,
                        f"{base_url}/{ext_acc_id}/ads",
                        {
                            "fields": "id,name,campaign_id,adset_id,status,effective_status",
                            "limit": 100,
                            "access_token": token,
                        },
                    )
                    ad_map: Dict[str, AdCreative] = {}
                    for a_data in ads_raw:
                        a_ext = str(a_data["id"])
                        s_ext = str(a_data.get("adset_id", ""))
                        adset = adset_map.get(s_ext)
                        if not adset:
                            continue
                        ad_obj = (
                            db.query(AdCreative)
                            .filter(AdCreative.platform == "meta", AdCreative.external_id == a_ext)
                            .first()
                        )
                        if not ad_obj:
                            ad_obj = AdCreative(
                                platform="meta",
                                ad_account_id=account.id,
                                campaign_id=adset.campaign_id,
                                ad_set_id=adset.id,
                                external_id=a_ext,
                                name=a_data.get("name") or a_ext,
                            )
                            db.add(ad_obj)
                        ad_obj.ad_account_id = account.id
                        ad_obj.campaign_id = adset.campaign_id
                        ad_obj.ad_set_id = adset.id
                        ad_obj.name = a_data.get("name") or a_ext
                        ad_obj.status = a_data.get("effective_status") or a_data.get("status") or "ACTIVE"
                        ad_obj.last_sync_at = now_ts
                        db.flush()
                        ad_map[a_ext] = ad_obj
                        summary["synced_ads"] += 1

                    # Insights diários no nível de anúncio
                    insights_raw = await self._fetch_all_pages(
                        client,
                        f"{base_url}/{ext_acc_id}/insights",
                        {
                            "level": "ad",
                            "fields": (
                                "ad_id,adset_id,campaign_id,spend,impressions,reach,"
                                "clicks,inline_link_clicks,actions,"
                                "video_thruplay_watched_actions,date_start"
                            ),
                            "time_increment": 1,
                            "time_range": f'{{"since":"{start_dt.isoformat()}","until":"{end_dt.isoformat()}"}}',
                            "limit": 200,
                            "access_token": token,
                        },
                    )
                    for row in insights_raw:
                        a_ext = str(row.get("ad_id", ""))
                        ad_obj = ad_map.get(a_ext)
                        if not ad_obj:
                            continue
                        date_str = row.get("date_start")
                        if not date_str:
                            continue
                        m_date = date.fromisoformat(date_str)
                        metric = (
                            db.query(AdMetricDaily)
                            .filter(
                                AdMetricDaily.platform == "meta",
                                AdMetricDaily.ad_id == ad_obj.id,
                                AdMetricDaily.metric_date == m_date,
                            )
                            .first()
                        )
                        if not metric:
                            metric = AdMetricDaily(
                                platform="meta",
                                ad_account_id=account.id,
                                campaign_id=ad_obj.campaign_id,
                                ad_set_id=ad_obj.ad_set_id,
                                ad_id=ad_obj.id,
                                metric_date=m_date,
                            )
                            db.add(metric)
                        metric.spend_cents = _to_cents(row.get("spend"))
                        metric.impressions = int(row.get("impressions") or 0)
                        metric.reach = int(row.get("reach") or 0)
                        metric.clicks = int(row.get("clicks") or 0)
                        metric.link_clicks = int(row.get("inline_link_clicks") or 0)
                        actions_list = row.get("actions")
                        metric.landing_page_views = _extract_action_count(
                            actions_list,
                            ("landing_page_view", "omni_landing_page_view"),
                        )
                        metric.initiate_checkout = _extract_action_count(
                            actions_list,
                            (
                                "initiate_checkout",
                                "omni_initiated_checkout",
                                "offsite_conversion.fb_pixel_initiate_checkout",
                            ),
                        )
                        metric.video_3s_views = _extract_action_count(
                            actions_list,
                            ("video_view",),
                        )
                        metric.video_thruplay = _extract_action_count(
                            row.get("video_thruplay_watched_actions"),
                            ("video_view",),
                        )
                        summary["synced_metrics"] += 1

                    db.commit()
                except Exception as exc:
                    db.rollback()
                    logger.error(
                        "Erro ao sincronizar conta Meta %s (continuando demais contas): %s",
                        ext_acc_id,
                        exc,
                    )
                    summary["errors"].append(f"Conta {ext_acc_id}: {exc}")

            cfg = db.query(IntegrationConfig).filter(IntegrationConfig.platform == "meta").first()
            if cfg:
                cfg.is_connected = summary["synced_accounts"] > 0 or not summary["errors"]
                cfg.last_sync_at = now_business()
                cfg.last_error = "; ".join(summary["errors"]) if summary["errors"] else None
                db.commit()

            try:
                summary["reattributed_orders"] = reattribute_unlinked_orders(db)
            except Exception as reattr_exc:
                logger.warning("Falha ao reatribuir pedidos pós-sync Meta: %s", reattr_exc)

            return summary
        except Exception as exc:
            logger.error("Erro geral na sincronização da Meta Ads: %s", exc)
            cfg = db.query(IntegrationConfig).filter(IntegrationConfig.platform == "meta").first()
            if cfg:
                cfg.last_error = str(exc)
                db.commit()
            raise
        finally:
            if own_client:
                await client.aclose()

    async def update_entity(
        self,
        db: Session,
        level: str,
        entity_id: int,
        status: Optional[str] = None,
        daily_budget_cents: Optional[int] = None,
    ) -> Dict[str, Any]:
        """Atualiza status (ACTIVE/PAUSED) e/ou orçamento diário diretamente na Meta Graph API."""
        model_map = {
            "campaigns": AdCampaign,
            "adsets": AdSet,
            "ads": AdCreative,
        }
        model_cls = model_map.get(level)
        if not model_cls:
            raise ValueError("Nível inválido para edição. Use campaigns, adsets ou ads.")

        if level == "ads" and daily_budget_cents is not None:
            raise ValueError("Anúncios individuais não possuem orçamento próprio na Meta Ads.")

        if status is None and daily_budget_cents is None:
            raise ValueError("Informe ao menos status ou orçamento diário para atualizar.")

        entity = db.query(model_cls).filter(model_cls.id == entity_id).first()
        if not entity:
            raise LookupError("Registro não encontrado.")

        token, _, api_version = get_effective_meta_credentials(db)
        if not token:
            raise RuntimeError("Token de acesso da Meta não configurado ou desativado.")

        payload: Dict[str, Any] = {"access_token": token}
        if status is not None:
            payload["status"] = status
        if daily_budget_cents is not None:
            payload["daily_budget"] = str(daily_budget_cents)

        url = f"https://graph.facebook.com/{api_version}/{entity.external_id}"
        client = self._external_client or httpx.AsyncClient(timeout=20.0)
        own_client = self._external_client is None
        try:
            resp = await client.post(url, data=payload, timeout=20.0)
            if resp.status_code >= 400:
                try:
                    err_body = resp.json()
                    msg = (
                        err_body.get("error", {}).get("error_user_msg")
                        or err_body.get("error", {}).get("message")
                        or resp.text
                    )
                except Exception:
                    msg = resp.text
                logger.warning(
                    "Meta API recusou atualização de %s #%s (%s): %s",
                    level,
                    entity_id,
                    entity.external_id,
                    msg,
                )
                raise RuntimeError(f"Meta API recusou a alteração: {msg}")

            if status is not None:
                entity.status = status
            if daily_budget_cents is not None and hasattr(entity, "daily_budget_cents"):
                entity.daily_budget_cents = daily_budget_cents
            entity.last_sync_at = now_business()
            db.commit()
            db.refresh(entity)

            logger.info(
                "Entidade Meta %s #%s (%s) atualizada: status=%s, daily_budget_cents=%s",
                level,
                entity.id,
                entity.external_id,
                entity.status,
                getattr(entity, "daily_budget_cents", 0),
            )
            return {
                "id": entity.id,
                "external_id": entity.external_id,
                "name": entity.name,
                "status": entity.status,
                "budget_cents": getattr(entity, "daily_budget_cents", 0)
                or getattr(entity, "lifetime_budget_cents", 0)
                or 0,
                "last_sync_at": entity.last_sync_at.isoformat() if entity.last_sync_at else None,
            }
        finally:
            if own_client:
                await client.aclose()

    async def get_ad_creative_preview(self, db: Session, ad_id: int) -> Dict[str, Any]:
        """Busca sob demanda na Meta Graph API a mídia (vídeo/imagem) e copy do anúncio sem salvar em disco."""
        ad_obj = db.query(AdCreative).filter(AdCreative.id == ad_id).first()
        if not ad_obj:
            raise LookupError("Anúncio não encontrado.")

        token, _, api_version = get_effective_meta_credentials(db)
        if not token:
            raise ValueError("Token da Meta Ads não configurado ou desativado.")

        base_url = f"https://graph.facebook.com/{api_version}"
        own_client = self._external_client is None
        client = self._external_client or httpx.AsyncClient()

        try:
            ad_resp = await client.get(
                f"{base_url}/{ad_obj.external_id}",
                params={
                    "fields": (
                        "id,name,status,effective_status,"
                        "creative{id,name,title,body,thumbnail_url,image_url,video_id,"
                        "call_to_action_type,object_story_spec}"
                    ),
                    "access_token": token,
                },
                timeout=20.0,
            )
            if ad_resp.status_code >= 400:
                try:
                    err = ad_resp.json().get("error", {}).get("message") or ad_resp.text
                except Exception:
                    err = ad_resp.text
                raise RuntimeError(f"Meta API recusou consulta do anúncio: {err}")

            ad_data = ad_resp.json()
            creative = ad_data.get("creative") or {}
            story_spec = creative.get("object_story_spec") or {}
            video_data = story_spec.get("video_data") or {}
            link_data = story_spec.get("link_data") or {}

            video_id = str(creative.get("video_id") or video_data.get("video_id") or "").strip() or None
            image_url = (
                creative.get("image_url")
                or video_data.get("image_url")
                or link_data.get("picture")
                or creative.get("thumbnail_url")
            )
            primary_text = (
                creative.get("body")
                or video_data.get("message")
                or link_data.get("message")
                or ""
            )
            headline = (
                creative.get("title")
                or video_data.get("title")
                or link_data.get("name")
                or ""
            )
            cta = (
                creative.get("call_to_action_type")
                or (video_data.get("call_to_action") or {}).get("type")
                or (link_data.get("call_to_action") or {}).get("type")
                or None
            )

            video_url: Optional[str] = None
            video_length_sec: Optional[float] = None
            preview_iframe_src: Optional[str] = None

            if video_id:
                try:
                    vid_resp = await client.get(
                        f"{base_url}/{video_id}",
                        params={"fields": "source,picture,length,title", "access_token": token},
                        timeout=15.0,
                    )
                    if vid_resp.status_code == 200:
                        v_data = vid_resp.json()
                        src_val = v_data.get("source")
                        if isinstance(src_val, str) and src_val.startswith("https://"):
                            video_url = src_val
                        if not image_url and isinstance(v_data.get("picture"), str):
                            image_url = v_data.get("picture")
                        if v_data.get("length") is not None:
                            try:
                                video_length_sec = round(float(v_data["length"]), 1)
                            except (ValueError, TypeError):
                                video_length_sec = None
                except Exception as vid_exc:
                    logger.warning("Não foi possível obter source do vídeo %s: %s", video_id, vid_exc)

            # Fallback: preview oficial da Meta caso não haja video_url direta
            if not video_url:
                try:
                    prev_resp = await client.get(
                        f"{base_url}/{ad_obj.external_id}/previews",
                        params={"ad_format": "MOBILE_FEED_STANDARD", "access_token": token},
                        timeout=15.0,
                    )
                    if prev_resp.status_code == 200:
                        prev_list = prev_resp.json().get("data") or []
                        if prev_list and isinstance(prev_list[0].get("body"), str):
                            m = re.search(r'src="(https://[^"]+)"', prev_list[0]["body"])
                            if m:
                                preview_iframe_src = m.group(1).replace("&amp;", "&")
                except Exception as prev_exc:
                    logger.warning("Falha ao buscar preview iframe do anúncio %s: %s", ad_obj.external_id, prev_exc)

            media_type = "video" if (video_id or video_url) else ("image" if image_url else "unknown")

            return {
                "ad_id": ad_obj.id,
                "external_id": ad_obj.external_id,
                "name": ad_obj.name,
                "status": ad_obj.status,
                "media_type": media_type,
                "video_id": video_id,
                "video_url": video_url,
                "video_length_sec": video_length_sec,
                "image_url": image_url if isinstance(image_url, str) and image_url.startswith("https://") else None,
                "preview_iframe_src": preview_iframe_src,
                "primary_text": primary_text,
                "headline": headline,
                "cta": cta,
            }
        finally:
            if own_client:
                await client.aclose()
