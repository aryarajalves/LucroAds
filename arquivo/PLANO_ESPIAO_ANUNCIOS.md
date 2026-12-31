# Plano de Implementação — Espião de Anúncios & Coleção (Swipe File)

Este documento descreve, passo a passo, a construção do módulo **Espião de Anúncios** no **LucroAds**, projetado para **não depender de um único provedor** (suportando Modo Direto + Apify + SearchApi.io), **interpretar automaticamente** os anúncios encontrados (Termômetro de Escala + Tipo de Funil + Análise opcional com IA) e **preservar os vídeos/criativos no Backblaze B2** para que nunca expirem.

> **Regras técnicas obrigatórias em todas as etapas:**
> - Auto-migração idempotente no startup (`backend/app/db/migrations.py`) + script rastreável em `backend/scripts/` + registro em `arquivo/DATABASE_SCHEMA_LOG.md`.
> - Paginação real no banco (`page`/`limit`, máx. 100, `ORDER BY` determinístico com `id`).
> - Proteção anti-SSRF em qualquer URL externa/download de mídia, validação de tipo/tamanho e sem burlar CAPTCHA/anti-bot.
> - Pop-ups centralizados (`createPortal`, não fecham ao clicar fora, `ESC`, `ConfirmModal` com 1 botão Cancelar para exclusões) e bloqueio de autofill.
> - Limites de código: backend ≤ 1000 linhas, frontend ≤ 500 linhas, testes unitários 100% aprovados.

---

## ✅ Etapa 1 — Coleção (Swipe File), Interpretação Automática e Backup no Backblaze B2 (CONCLUÍDA)

**Objetivo:** entregar imediatamente a tela **Espião** funcionando (mesmo sem nenhuma API paga configurada), permitindo salvar anúncios por link da Biblioteca da Meta ou cadastro rápido, organizar em pastas, interpretar escala/funil automaticamente e guardar vídeos/imagens com segurança no Backblaze B2.

### Passo a passo
- [x] **1. Banco de dados (auto-migração idempotente + script rastreável):**
  - Tabelas `spy_collections`, `spy_saved_ads` e `spy_provider_settings` criadas em `backend/app/models/ad_spy.py`, registradas em `models/__init__.py`, índices em `backend/app/db/migrations.py`, script `backend/scripts/2026_12_31_add_ad_spy_tables.py` e log em `arquivo/DATABASE_SCHEMA_LOG.md`.
- [x] **2. Interpretador Automático + Storage de Mídia (`backend/app/services/ad_spy/`):**
  - `interpreter.py` (Termômetro de Escala + Tipo de Funil + extração de ID) e `media_storage.py` (anti-SSRF, limite 35 MB, whitelist de mídia, upload no Backblaze B2 com fallback local).
- [x] **3. Endpoints (`backend/app/api/routes/ad_spy.py`):**
  - CRUD paginado de pastas e anúncios, filtros combinados, proteção contra `javascript:` e streaming seguro (`/api/spy/ads/{id}/media`).
- [x] **4. Frontend (`Espião` no menu lateral):**
  - `SpyPage.tsx`, `SpyAdCard.tsx`, `SpySaveAdModal.tsx` e `SpyCollectionModal.tsx` integrados ao `Sidebar.tsx` e `App.tsx` com `ConfirmModal` para exclusões.
- [x] **5. Validação:**
  - Testes backend (`backend/tests/test_ad_spy_collection.py`) e frontend (`frontend/src/__tests__/SpyPage.test.tsx`) aprovados 100%.

---

## ✅ Etapa 2 — Motor de Busca Multi-Provedor (Modo Direto + Apify + SearchApi.io) (CONCLUÍDA)

**Objetivo:** permitir digitar qualquer tema (ex.: `"mapa astral"`, `"astrologia"`) ou nome/link de página dentro do LucroAds e vasculhar anúncios ativos na Biblioteca de Anúncios da Meta usando o provedor de sua preferência, sem ficar preso a apenas um serviço.

### Passo a passo
- [x] **1. Arquitetura de Provedores Plugáveis (`backend/app/services/ad_spy/providers/`):**
  - `base.py`, `direct_provider.py` (Modo Direto sem API paga, respeitando limites anti-bot da Meta), `apify_provider.py` (Apify US\$ 5 grátis/mês), `searchapi_provider.py` (SearchApi.io 2–4s) e `manager.py` (fallback automático + máscara de segredos).
- [x] **2. Endpoints de Busca & Configuração (`backend/app/api/routes/ad_spy.py`):**
  - `POST /api/spy/search` (busca multi-provedor com filtro `only_scaling`) e `GET / PUT /api/spy/settings` (restrito a `admin` e `super_admin`).
- [x] **3. Frontend (`Explorar` + Modal `Provedores` na tela Espião):**
  - `SpyExploreTab.tsx` (busca por tema, país, mídia, motor, filtro *Só Escalando* e botão *Salvar na Coleção* em 1 clique) + `SpyProviderConfigModal.tsx` (com bloqueio anti-autofill e tokens mascarados).
- [x] **4. Validação:**
  - Testes backend (`backend/tests/test_ad_spy_providers.py`) e frontend (`frontend/src/__tests__/SpyPage.test.tsx`) aprovados 100%.

---

## ✅ Etapa 3 — Interpretação de Criativos com IA (Opcional — Gemini / OpenAI) (CONCLUÍDA)

**Objetivo:** com 1 clique em qualquer anúncio encontrado ou salvo, gerar uma análise estratégica completa da copy e estrutura persuasiva, além de sugestões de adaptação para o seu próprio produto.

### Passo a passo
- [x] **1. Serviço de Análise (`backend/app/services/ad_spy/ai_analyzer.py`):**
  - Suporte a **Gemini** (`gemini-2.0-flash`) e **OpenAI** (`gpt-4o-mini`), salvando o JSON estruturado em `ai_analysis_json` (cache no banco), com travas obrigatórias: `max_length`, `max_tokens`, rate limit por `user_id` (15/hora) e lock de 1 geração simultânea.
- [x] **2. Frontend (`SpyAiAnalysisModal.tsx` + `SpyAdCard.tsx` + `SpyProviderConfigModal.tsx`):**
  - Botão **Interpretar IA** / **Ver Análise IA** nos cards da coleção, pop-up centralizado com diagnóstico completo, contexto opcional do produto, botão **Copiar Análise** e configuração da chave Gemini/OpenAI no modal **Provedores**.
- [x] **3. Validação:**
  - Testes backend (`backend/tests/test_ad_spy_ai.py`) e frontend (`frontend/src/__tests__/SpyPage.test.tsx`) aprovados 100%.

---

## ✅ Etapa 4 — Radar de Concorrentes (Monitoramento Contínuo) (CONCLUÍDA)

**Objetivo:** acompanhar automaticamente as páginas dos seus principais concorrentes e descobrir rapidamente quando eles sobem novos criativos ou escalam um anúncio.

### Passo a passo
- [x] **1. Banco de dados:**
  - Tabela `spy_competitors` + índices criados em `backend/app/models/ad_spy.py`, `backend/app/db/migrations.py`, `backend/scripts/2026_12_31_add_spy_competitors_table.py` e `arquivo/DATABASE_SCHEMA_LOG.md`.
- [x] **2. Motor de verificação (`backend/app/services/ad_spy/competitor_radar.py`):**
  - Endpoints `/api/spy/competitors`, `/toggle` e `/check` atualizando `active_ads_count`, `scaling_ads_count` e `last_checked_at` com link direto para a Biblioteca da Meta.
- [x] **3. Frontend:**
  - Aba **Radar de Concorrentes** (`SpyCompetitorsTab.tsx` + `SpyCompetitorModal.tsx`) na tela **Espião** com verificação em 1 clique, atalho para salvar anúncios encontrados na coleção e exclusão segura via `ConfirmModal`.
- [x] **4. Validação:**
  - Testes backend (`backend/tests/test_ad_spy_competitors.py`) e frontend (`frontend/src/__tests__/SpyPage.test.tsx`) aprovados 100%.

---

## Resumo do Roadmap — Espião de Anúncios

| Etapa | Funcionalidade | Status | Altera Banco? | Impacto Principal |
| :---: | :--- | :---: | :---: | :--- |
| **1** | Coleção (Swipe File) + Interpretação Automática + Backblaze B2 | ✅ Concluída | Sim (`3` tabelas) | Salva criativos para sempre e classifica escala/funil |
| **2** | Busca Multi-Provedor (**Direto** + **Apify** + **SearchApi.io**) | ✅ Concluída | Não | Busca por tema/concorrente sem depender de 1 único serviço |
| **3** | Interpretação de Criativos com IA (**Gemini / OpenAI**) | ✅ Concluída | Não | Extrai gancho, mecanismo e ideias de adaptação em 1 clique |
| **4** | **Radar de Concorrentes** | ✅ Concluída | Sim (`1` tabela) | Monitora páginas concorrentes e novos criativos escalando |
