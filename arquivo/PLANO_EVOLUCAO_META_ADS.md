# Plano de Evolução — LucroAds (Foco 100% Meta Ads + Hotmart)

Este documento descreve, passo a passo, as próximas 4 funcionalidades planejadas para aumentar a produtividade operacional e proteger o lucro nas campanhas de Meta Ads.

> **Ordem recomendada de execução:** da mais rápida/imediata até a automação avançada, validando cada etapa com testes unitários, testes de regressão e build limpo.

---

## ✅ Etapa 1 — Memorização de Filtros e Visões Personalizadas (CONCLUÍDA)

**Objetivo:** evitar refazer filtros toda vez que abrir o LucroAds e permitir alternar em 1 clique entre visões de trabalho (ex.: *Operação Diária*, *Análise de Vídeo*, *Leads*).

### Passo a passo
- [x] **1. Persistência automática dos filtros atuais (`localStorage`):**
  - Hook `frontend/src/hooks/useMetaViews.ts` salva e restaura automaticamente `Status`, `Objetivo`, `Mostrar ocultas` e `Só com vendas`, mantendo o período sempre iniciando em **Hoje** (`today`).
- [x] **2. Gerenciador de Visões Personalizadas (Presets):**
  - Componente `frontend/src/components/MetaViewsMenu.tsx` (portal) no topo da tela Meta com 3 visões prontas (*Padrão*, *Operação Diária*, *Análise de Vídeo*) + botão **Salvar atual** (pop-up centralizado) + exclusão com pop-up de confirmação (`ConfirmModal`).
- [x] **3. Validação:**
  - Testes unitários em `frontend/src/__tests__/MetaViews.test.tsx` aprovados 100%.

---

## ✅ Etapa 2 — Coluna de Vendas Pendentes (PIX / Boleto Gerado) (CONCLUÍDA)

**Objetivo:** enxergar quantos PIX/boletos foram gerados por campanha, conjunto ou anúncio antes de decidir pausar um criativo.

### Passo a passo
- [x] **1. Backend (`backend/app/services/analytics/meta_service.py` e `dashboard.py`):**
  - Agregados `pending_sales_count` e `pending_revenue_cents` no SQL (sem consulta extra por linha e sem impactar `Vendas`/`Faturamento`/`ROAS`) + ordenação `sort_by=pending_sales`.
- [x] **2. Frontend (`MetaColumnsMenu.tsx`, `metaTableColumns.tsx`, `types/api.ts`):**
  - Coluna **`Pendentes (PIX)`** adicionada no menu **Colunas** (reordenável, ordenável, destaque âmbar e tooltip com potencial pendente em R$).
- [x] **3. MCP (`backend/app/services/mcp_service.py`):**
  - Expostos automaticamente em `list_meta_entities`.
- [x] **4. Validação:**
  - Testes backend (`test_meta_funnel_metrics.py`) e frontend (`MetaColumnsAndMetrics.test.tsx`) aprovados 100%.

---

## ✅ Etapa 3 — Métricas de Retenção de Vídeo (`Hook Rate` e `Hold Rate`) (CONCLUÍDA)

**Objetivo:** diagnosticar rapidamente se um criativo em vídeo está falhando nos primeiros 3 segundos (gancho), no meio da copy (retenção) ou na página/quiz.

### Passo a passo
- [x] **1. Banco de dados (auto-migração idempotente + script rastreável):**
  - Colunas `video_3s_views` e `video_thruplay` adicionadas em `ad_metrics_daily` (`backend/app/models/ad_entities.py`, `backend/app/db/migrations.py`, `backend/scripts/2026_12_31_add_video_retention_columns.py` e `arquivo/DATABASE_SCHEMA_LOG.md`).
- [x] **2. Sincronização Meta Ads (`backend/app/services/meta_sync.py`):**
  - Insights agora solicita `video_thruplay_watched_actions` e extrai `actions[video_view]` → `video_3s_views` e `video_thruplay_watched_actions` → `video_thruplay`.
- [x] **3. Cálculo e ordenação SQL (`backend/app/services/analytics/meta_service.py` e `dashboard.py`):**
  - `hook_rate_percent` (`video_3s_views / impressions * 100`) e `hold_rate_percent` (`video_thruplay / video_3s_views * 100`) com proteção contra divisão por zero, resumo total e `sort_by=hook_rate|hold_rate`.
- [x] **4. Frontend (`MetaColumnsMenu.tsx`, `metaTableColumns.tsx`, `types/api.ts`):**
  - Colunas **`Hook Rate`** e **`Hold Rate`** adicionadas no menu **Colunas** (reordenáveis, ordenáveis e com destaque visual verde em benchmarks altos).
- [x] **5. Validação:**
  - Testes backend (`test_meta_funnel_metrics.py`) e frontend (`MetaColumnsAndMetrics.test.tsx`) aprovados 100%.

---

## ✅ Etapa 4 — Regras Automáticas de Stop-Loss e Escala (CONCLUÍDA)

**Objetivo:** evitar que conjuntos/anúncios gastando sem vender comam o lucro dos campeões, com opção de **apenas avisar** (WhatsApp/Webhook) ou **pausar automaticamente na Meta Ads**.

### Passo a passo
- [x] **1. Banco de dados (auto-migração idempotente + script rastreável):**
  - Tabelas `ad_automation_rules` e `ad_automation_logs` + índices criados em `backend/app/models/automation.py`, `backend/app/db/migrations.py`, `backend/scripts/2026_12_31_add_automation_rules_tables.py` e registrados em `arquivo/DATABASE_SCHEMA_LOG.md`.
- [x] **2. Motor de avaliação (`backend/app/services/automation_rules.py`):**
  - Avaliação automática após cada sincronização periódica da Meta Ads (`backend/app/main.py`), com cooldown por entidade, isolamento de falha parcial, validação anti-SSRF e pausa opcional na Meta.
- [x] **3. Endpoints (`backend/app/api/routes/automations.py`):**
  - CRUD completo, toggle, simulação **Dry-Run** (`/simulate`), execução imediata (`/run-now`) e histórico paginado (`/logs`) protegidos para `admin` e `super_admin`.
- [x] **4. Frontend (`Configurações → Regras Automáticas` + Destaque na Tabela Meta):**
  - `AutomationRulesTab.tsx` + `AutomationRuleModal.tsx` com modelos rápidos, simulador dry-run, histórico de execuções e pop-up de confirmação para exclusão.
  - Destaque visual automático nas linhas da `MetaDataTable.tsx` (borda e fundo suaves em verde `Escala`, âmbar `CPA alto` e vermelho `Stop-Loss` + badge compacto com tooltip do motivo).
- [x] **5. Validação:**
  - Testes backend (`backend/tests/test_automation_rules.py`) e frontend (`frontend/src/__tests__/AutomationRulesTab.test.tsx`) aprovados 100%.

---

## Resumo do Roadmap

| Etapa | Funcionalidade | Status | Altera Banco? | Impacto Principal |
| :---: | :--- | :---: | :---: | :--- |
| **1** | Memorizar filtros + Visões Personalizadas | ✅ Concluída | Não | Agilidade diária (1 clique) |
| **2** | Coluna **Pendentes (PIX)** na tabela Meta | ✅ Concluída | Não | Evita pausar conjuntos com PIX gerado |
| **3** | Colunas **Hook Rate** e **Hold Rate** | ✅ Concluída | Sim (`2` colunas) | Diagnóstico rápido de criativos em vídeo |
| **4** | Regras Automáticas (Stop-Loss & Escala) | ✅ Concluída | Sim (`2` tabelas) | Protege o lucro no piloto automático |
