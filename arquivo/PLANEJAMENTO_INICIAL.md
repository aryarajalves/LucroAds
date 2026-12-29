# Planejamento Inicial — Projeto UTMFY (Clone focado em Meta Ads + Hotmart)

## 1. Estrutura de Pastas

```text
UTMFY - Projeto/
├── backend/     # API Python (FastAPI) + sincronização Meta Ads + Webhook Hotmart
├── frontend/    # Interface React (Vite + TypeScript + Tailwind)
├── docker/      # Dockerfiles e docker-compose (local e produção)
└── arquivo/     # Documentação, decisões de arquitetura e regras de negócio
```

## 2. Mapa de Portas Reservadas (Verificadas como Livres)

Após varredura nas portas ativas do Windows, contêineres Docker existentes e projetos em `Projetos Principais`, definimos o padrão `xx42` sem nenhum conflito:

| Serviço | Porta Externa (Host) | Porta Interna (Container) | Status |
| :--- | :---: | :---: | :--- |
| **Frontend (React)** | `5242` | `5173` (dev) / `80` (prod) | Livre |
| **Backend (FastAPI)** | `8042` | `8000` | Livre |
| **PostgreSQL** | `5442` | `5432` | Livre |

## 3. Escopo Baseado nas Referências da UTMify

### Tela 1 — Resumo (Dashboard Principal)
- **Filtros:** Período de Visualização (`America/Sao_Paulo`), Conta de Anúncio, Fonte de Tráfego, Plataforma (Hotmart), Produto.
- **KPIs Principais (Linha 1):** Faturamento Líquido, Gastos com Anúncios, ROAS, Lucro.
- **Painel Lateral:** Vendas por Produto.
- **Métricas Secundárias:** Vendas Pendentes, ROI, Custos de Produto, Vendas Reembolsadas, Margem (%), Despesas Adicionais, Imposto sobre Vendas, Reembolso (%), Taxas.

### Tela 2 — Meta Ads (Hierarquia)
- **Abas:** Contas | Campanhas | Conjuntos | Anúncios.
- **Controles:** Banner de status de conexão com o Facebook/Meta, botão **Atualizar**, timestamp da última sincronização e badge de status do tracking.
- **Filtros:** Nome da Campanha, Status da Campanha, Período de Visualização, Conta de Anúncio, Produto.
- **Tabela:** Status (com toggle futuro), Nome, Orçamento, Últ. Atualização, Vendas, CPA, Gastos, Faturamento, Lucro, ROAS.

### Menu Lateral (Estrutura Modular)
- **Ativos no MVP:** Resumo, Meta, UTMs, Integrações (Meta + Hotmart), Taxas, Despesas, Pedidos.
- **Preparados para evolução:** Regras, Relatórios, Eventos, Google, TikTok (canais futuros).
