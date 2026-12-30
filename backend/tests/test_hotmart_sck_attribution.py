import pytest

from app.db.migrations import run_schema_migrations, seed_initial_data
from app.db.session import Base
from app.models import AdAccount, AdCampaign, AdCreative, AdSet
from app.services.hotmart_webhook import process_hotmart_event, reattribute_unlinked_orders
from tests.test_utmfy import TestingSessionLocal, test_engine


def _reset_db():
    Base.metadata.drop_all(bind=test_engine)
    run_schema_migrations(test_engine)
    db = TestingSessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()


def _make_hotmart_payload(tx_id: str, sck: str):
    return {
        "event": "PURCHASE_APPROVED",
        "version": "2.0.0",
        "data": {
            "buyer": {"name": "Cliente Teste", "email": "cliente@teste.com"},
            "product": {"id": 8349168, "name": "Bússola Astrológica"},
            "purchase": {
                "transaction": tx_id,
                "status": "APPROVED",
                "price": {"value": 47, "currency_value": "BRL"},
                "full_price": {"value": 47, "currency_value": "BRL"},
                "origin": {"sck": sck},
                "order_date": 1798642073000,
                "approved_date": 1798642133000,
            },
            "commissions": [
                {"value": 7.14, "source": "MARKETPLACE", "currency_value": "BRL"},
                {"value": 25.9, "source": "PRODUCER", "currency_value": "BRL"},
            ],
        },
    }


@pytest.mark.regression
def test_hotmart_simple_sck_matches_ad_name_and_populates_full_hierarchy():
    """Valida atribuição automática quando Hotmart envia apenas origin.sck com o nome do anúncio."""
    _reset_db()
    db = TestingSessionLocal()
    try:
        acc = AdAccount(platform="meta", external_id="act_sck_1", name="Conta SCK")
        db.add(acc)
        db.flush()
        camp = AdCampaign(
            platform="meta",
            ad_account_id=acc.id,
            external_id="camp_sck_1",
            name="BUS_VENDAS_QUIZ_TESTE_ABO",
            status="ACTIVE",
        )
        db.add(camp)
        db.flush()
        adset = AdSet(
            platform="meta",
            ad_account_id=acc.id,
            campaign_id=camp.id,
            external_id="adset_sck_1",
            name="Conjunto Aberto",
            status="ACTIVE",
        )
        db.add(adset)
        db.flush()
        ad = AdCreative(
            platform="meta",
            ad_account_id=acc.id,
            campaign_id=camp.id,
            ad_set_id=adset.id,
            external_id="ad_sck_1",
            name="AD05_pensa-demais_G1_V2_20261229",
            status="ACTIVE",
        )
        db.add(ad)
        db.commit()

        order = process_hotmart_event(
            db,
            _make_hotmart_payload("HP3204374744", "AD05_pensa-demais_G1_V2_20261229"),
        )
        assert order.attributed_account_id == acc.id
        assert order.attributed_campaign_id == camp.id
        assert order.attributed_ad_set_id == adset.id
        assert order.attributed_ad_id == ad.id
        assert order.net_amount_cents == 2590
    finally:
        db.close()


@pytest.mark.regression
def test_reattribute_unlinked_orders_links_sales_received_before_meta_sync():
    """Ordem inversa: venda chega antes do anúncio existir; após sync, reatribuição vincula."""
    _reset_db()
    db = TestingSessionLocal()
    try:
        # 1. Venda chega antes do anúncio existir no banco -> fica sem atribuição
        order = process_hotmart_event(
            db,
            _make_hotmart_payload("HP_BEFORE_SYNC", "AD05_pensa-demais_G1_V2_20261229"),
        )
        assert order.attributed_campaign_id is None

        # 2. Venda com sck inexistente permanece sem atribuição
        order_unknown = process_hotmart_event(
            db,
            _make_hotmart_payload("HP_UNKNOWN_SCK", "ORIGEM_ORGANICA_QUALQUER"),
        )
        assert order_unknown.attributed_campaign_id is None

        # 3. Sync da Meta cadastra o anúncio correspondente
        acc = AdAccount(platform="meta", external_id="act_sck_2", name="Conta 2")
        db.add(acc)
        db.flush()
        camp = AdCampaign(
            platform="meta",
            ad_account_id=acc.id,
            external_id="camp_sck_2",
            name="Campanha 2",
            status="ACTIVE",
        )
        db.add(camp)
        db.flush()
        adset = AdSet(
            platform="meta",
            ad_account_id=acc.id,
            campaign_id=camp.id,
            external_id="adset_sck_2",
            name="Conjunto 2",
            status="ACTIVE",
        )
        db.add(adset)
        db.flush()
        ad = AdCreative(
            platform="meta",
            ad_account_id=acc.id,
            campaign_id=camp.id,
            ad_set_id=adset.id,
            external_id="ad_sck_2",
            name="AD05_pensa-demais_G1_V2_20261229",
            status="ACTIVE",
        )
        db.add(ad)
        db.commit()

        # 4. Reatribuição automática vincula exatamente 1 pedido e ignora o desconhecido
        count = reattribute_unlinked_orders(db)
        assert count == 1
        db.refresh(order)
        db.refresh(order_unknown)
        assert order.attributed_campaign_id == camp.id
        assert order.attributed_ad_set_id == adset.id
        assert order.attributed_ad_id == ad.id
        assert order_unknown.attributed_campaign_id is None
    finally:
        db.close()
