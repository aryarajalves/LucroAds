# Log de Schema do Banco de Dados

| Data | Tabelas / Alterações | Script Rastreável | Observações |
| :--- | :--- | :--- | :--- |
| 2026-12-28 | Criação inicial: `users`, `integration_configs`, `ad_accounts`, `ad_campaigns`, `ad_sets`, `ad_creatives`, `ad_metrics_daily`, `products`, `orders`, `finance_settings`, `expenses` + índices de filtro/ordenação | `backend/scripts/2026_12_28_initial_schema.py` | Auto-migração idempotente no `lifespan` do FastAPI (`backend/app/db/migrations.py`) com suporte a PostgreSQL e SQLite. |
| 2026-12-28 | `users`: adicionada coluna `whatsapp VARCHAR(32)` | `backend/scripts/2026_12_28_add_user_whatsapp.py` | Auto-migração idempotente em `REQUIRED_COLUMNS["users"]` (`backend/app/db/migrations.py`) para PostgreSQL e SQLite. |
| 2026-12-28 | Novas tabelas `infra_alert_settings` e `infra_metric_peaks` | `backend/scripts/2026_12_28_add_infra_tables.py` | Auto-migração idempotente no `lifespan` (`backend/app/db/migrations.py`) + seed padrão de alertas. |
| 2026-12-28 | Novas tabelas `backup_settings` e `backup_records` | `backend/scripts/2026_12_28_add_backup_tables.py` | Auto-migração idempotente no `lifespan` (`backend/app/db/migrations.py`) + seed padrão de agendamento (6h / 30 dumps). |
| 2026-12-28 | Nova tabela `system_health_audits` | `backend/scripts/2026_12_28_add_audit_table.py` | Auto-migração idempotente no `lifespan` (`backend/app/db/migrations.py`) para histórico de auditorias de integridade, profiler SQL e auditoria de UI. |
| 2026-12-28 | `ad_campaigns`: adicionadas colunas `category VARCHAR(24) NOT NULL DEFAULT 'sales'` e `is_hidden BOOLEAN NOT NULL DEFAULT FALSE` + índices | `backend/scripts/2026_12_28_add_campaign_category_hidden.py` | Auto-migração idempotente em `REQUIRED_COLUMNS["ad_campaigns"]` (`backend/app/db/migrations.py`) para PostgreSQL e SQLite. |
| 2026-12-29 | Nova tabela `password_reset_tokens` (tokens SHA-256 de uso único e expiração de 24h) | `backend/scripts/2026_12_29_add_password_reset_tokens.py` | Auto-migração idempotente no `lifespan` (`Base.metadata.create_all` em `backend/app/db/migrations.py`) para PostgreSQL e SQLite. |

## 2026-12-30 — Métricas de Funil Meta Ads (`ad_metrics_daily`)
- **Tabela afetada:** `ad_metrics_daily`
- **Colunas adicionadas:**
  - `landing_page_views` (`BIGINT NOT NULL DEFAULT 0` / SQLite `INTEGER NOT NULL DEFAULT 0`) — visualizações da página de destino (Meta Insights `actions`)
  - `initiate_checkout` (`BIGINT NOT NULL DEFAULT 0` / SQLite `INTEGER NOT NULL DEFAULT 0`) — finalizações de compra iniciadas (Meta Insights `actions`)
- **Auto-migração no startup:** incluída em `REQUIRED_COLUMNS["ad_metrics_daily"]` de `backend/app/db/migrations.py` (executada no `lifespan` do `backend/app/main.py`).
- **Script rastreável:** `backend/scripts/2026_12_30_add_ad_metrics_funnel_columns.py`

## 2026-12-30 — Separação de Order Bumps (`orders`)
- **Tabela afetada:** `orders`
- **Colunas adicionadas:**
  - `is_order_bump` (`BOOLEAN NOT NULL DEFAULT FALSE` / SQLite `0`) — identifica se o pedido é um Order Bump (`data.purchase.order_bump.is_order_bump`)
  - `parent_transaction_id` (`VARCHAR(128)`) — código da transação principal vinculada ao Order Bump (`data.purchase.order_bump.parent_purchase_transaction`)
- **Índices:** `ix_orders_is_order_bump`, `ix_orders_parent_transaction_id`
- **Auto-migração no startup:** incluída em `REQUIRED_COLUMNS["orders"]` de `backend/app/db/migrations.py` (executada no `lifespan` do `backend/app/main.py`), com backfill único para transações Hotmart já existentes terminadas em `C2`/`C3`/`C4`.
- **Script rastreável:** `backend/scripts/2026_12_30_add_order_bump_columns.py`

## 2026-12-30 — Coprodutor no Tráfego & Taxa Marketplace (`orders`, `finance_settings`)
- **Tabelas afetadas:** `orders`, `finance_settings`
- **Colunas adicionadas:**
  - `orders.marketplace_fee_cents` (`BIGINT NOT NULL DEFAULT 0` / SQLite `INTEGER NOT NULL DEFAULT 0`) — taxa exata cobrada pela Hotmart (`commissions[MARKETPLACE]`)
  - `finance_settings.coproducer_shares_traffic` (`BOOLEAN NOT NULL DEFAULT FALSE` / SQLite `0`) — define se o coprodutor participa dos custos de tráfego (usando `gross_amount_cents - marketplace_fee_cents` no faturamento líquido)
- **Auto-migração no startup:** incluídas em `REQUIRED_COLUMNS` de `backend/app/db/migrations.py` (executada no `lifespan` do `backend/app/main.py`).
- **Script rastreável:** `backend/scripts/2026_12_30_add_coproducer_and_marketplace_fee.py`

## 2026-12-30 — Tokens de Acesso do Servidor MCP (`mcp_tokens`)
- **Tabela criada:** `mcp_tokens`
- **Colunas:** `id`, `name`, `token_prefix`, `token_hash` (SHA-256 único), `scopes` (JSON), `is_active`, `expires_at`, `last_used_at`, `created_by_user_id` (FK `users.id`), `created_at`
- **Índices:** `ix_mcp_tokens_token_hash` (unique), `ix_mcp_tokens_is_active`, `ix_mcp_tokens_created_at`
- **Auto-migração no startup:** `Base.metadata.create_all` + criação explícita dos índices em `backend/app/db/migrations.py` (PostgreSQL e SQLite).
- **Script rastreável:** `backend/scripts/2026_12_30_add_mcp_tokens_table.py`

## 2026-12-31 — Regras Automáticas de Stop-Loss e Escala (`ad_automation_rules`, `ad_automation_logs`)
- **Tabelas criadas:** `ad_automation_rules`, `ad_automation_logs`
- **Índices:** `ix_ad_automation_rules_is_active`, `ix_ad_automation_rules_created_at`, `ix_ad_automation_logs_rule_entity`
- **Auto-migração no startup:** `Base.metadata.create_all` + índices explícitos em `backend/app/db/migrations.py` (PostgreSQL e SQLite).
- **Script rastreável:** `backend/scripts/2026_12_31_add_automation_rules_tables.py`

## 2026-12-31 — Métricas de Retenção de Vídeo (`ad_metrics_daily`)
- **Tabela afetada:** `ad_metrics_daily`
- **Colunas adicionadas:**
  - `video_3s_views` (`BIGINT NOT NULL DEFAULT 0` / SQLite `INTEGER NOT NULL DEFAULT 0`) — visualizações de 3 segundos (`actions[video_view]`) para cálculo de **Hook Rate**
  - `video_thruplay` (`BIGINT NOT NULL DEFAULT 0` / SQLite `INTEGER NOT NULL DEFAULT 0`) — ThruPlay (`video_thruplay_watched_actions`) para cálculo de **Hold Rate**
- **Auto-migração no startup:** incluídas em `REQUIRED_COLUMNS["ad_metrics_daily"]` em `backend/app/db/migrations.py` (PostgreSQL e SQLite).
- **Script rastreável:** `backend/scripts/2026_12_31_add_video_retention_columns.py`
