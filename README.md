# LucroAds — v1.1.0

Plataforma interna de rastreamento de tráfego pago (**Meta Ads** — Facebook e Instagram), atribuição de vendas via UTMs (**Hotmart / ZapJords**) e análise de lucro real, ROAS e CPA em tempo real.

## Stack
- **Backend:** Python 3.12, FastAPI, SQLAlchemy 2.0, PostgreSQL 16, Argon2id (`argon2-cffi`), JWT.
- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, Lucide Icons.
- **Infraestrutura:** Docker Compose (`lucroads_postgres`, `lucroads_backend`, `lucroads_frontend` com Nginx).

## Principais Funcionalidades
- **Dashboard Resumo:** KPIs financeiros completos, Vendas por Produto, gráfico de Evolução Diária (`Faturamento × Gastos × Lucro`), separação em abas (*Indicadores & Produtos* / *Evolução Diária*) e toggle para incluir/excluir campanhas de conteúdo, leads e ocultas.
- **Dashboard Meta Ads:** visão hierárquica (*Contas → Campanhas → Conjuntos → Anúncios → Orgânico*) com drill-down clicável, ordenação real no SQL, persistência automática de filtros + **Visões Personalizadas (Presets)**, colunas reordenáveis e pesquisáveis (incluindo **Pendentes PIX**, **Hook Rate 3s**, **Hold Rate ThruPlay**, **Frequência**, **Order Bumps**, **CPC/CTR/CPM**), destaque visual de regras automáticas na tabela, controle de status (Ativar/Pausar) e edição de orçamento direto na Marketing API da Meta.
- **Regras Automáticas (Stop-Loss & Escala):** motor em `Configurações → Regras Automáticas` com simulação Dry-Run, cooldown por entidade, alerta via webhook (proteção SSRF) e pausa opcional na Meta Ads.
- **Servidor MCP:** endpoint `POST /api/mcp` com gestão de tokens e escopos em `Configurações → MCP`.
- **Configurações:** integrações **Meta Ads** (teste de token, descoberta de contas, badges de IDs e desativação segura) e **ZapJords** (`POST /api/webhooks/zapjords` unitário e em lote), gerador de **UTMs** (incluindo script React copiável para Quiz/Página de Vendas) e **Taxas e Impostos**.
- **Gestão de Usuários (RBAC):** perfis `super_admin` (único e protegido), `admin` e `user` com permissões granulares por tela e hash Argon2id obrigatório.
- **Servidor & Logs:** monitoramento de hardware/PostgreSQL com alertas via webhook (proteção SSRF), Backup Automático (Backblaze B2 S3 + fallback local com retenção e restauração), Logs Docker em tempo real e Auditoria da Plataforma (profiler SQL + varredura dinâmica de telas/botões).

## Estrutura do Projeto
- `backend/` — API FastAPI, serviços, models, migrações automáticas, testes (`pytest`) e `.env.example`.
- `frontend/` — interface React/Vite, componentes, testes (`vitest`).
- `docker/` — `docker-compose.yml`, `Dockerfile.backend`, `Dockerfile.frontend`, `nginx.conf`.
- `arquivo/` — documentação técnica (`DATABASE_SCHEMA_LOG.md`, `INTEGRACAO_ZAPJORDS_LUCROADS.md`).

## Como Rodar Localmente (Docker)
1. Copie `backend/.env.example` para `backend/.env` e preencha suas credenciais.
2. Suba a stack:
   ```bash
   docker compose --env-file backend/.env -f docker/docker-compose.yml up -d --build
   ```
3. Acesse:
   - **Frontend:** `http://localhost:5242`
   - **Backend (Healthcheck):** `http://localhost:8042/api/health`

## Versão Atual
- **Versão:** `1.1.0`
