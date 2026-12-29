# Guia de Integração: ZapJords → LucroAds (Encaminhamento de Vendas)

Este documento explica exatamente o que o **ZapJords** precisa implementar para encaminhar os webhooks de vendas (JSON bruto da **Hotmart**) para o **LucroAds**, tanto em **tempo real** quanto em **lote** (para importar histórico).

---

## 1. Resumo da Arquitetura

1. A **Hotmart** continua enviando os webhooks normalmente para o **ZapJords**.
2. Assim que o ZapJords recebe e salva um evento da Hotmart, ele **encaminha o JSON bruto original** (sem alterar/remover os campos de rastreamento `utm_*`, `sck`, `src`, `origin`, `tracking`) para o endpoint do **LucroAds**.
3. O encaminhamento deve ser **assíncrono / não bloqueante** (ex.: `BackgroundTasks` no FastAPI ou fila), para que uma eventual lentidão no LucroAds nunca atrase ou derrube o processamento principal do ZapJords.

---

## 2. Endpoint e Autenticação

- **Método:** `POST`
- **URL (Desenvolvimento local):** `http://localhost:8042/api/webhooks/zapjords`  
  *(Se o ZapJords estiver dentro de outro container Docker na mesma máquina Windows/Mac, use `http://host.docker.internal:8042/api/webhooks/zapjords`.)*
- **URL (Produção):** `https://<DOMINIO_DO_LUCROADS>/api/webhooks/zapjords`
- **Headers obrigatórios:**
  - `Content-Type: application/json`
  - `X-ZAPJORDS-SECRET: <SEGREDO_COMPARTILHADO>`

> **Configuração de variáveis de ambiente sugeridas no ZapJords:**
> ```env
> # [OPCIONAL] URL do endpoint de ingestão de vendas do LucroAds
> LUCROADS_WEBHOOK_URL=http://localhost:8042/api/webhooks/zapjords
> # [OPCIONAL] Segredo compartilhado (deve ser idêntico ao configurado em Configurações > Integrações > ZapJords no LucroAds)
> LUCROADS_WEBHOOK_SECRET=cole_aqui_o_mesmo_segredo_do_lucroads
> ```

---

## 3. Formatos de Payload Aceitos

### Opção A — Envio unitário (Tempo Real, a cada venda recebida)
Recomendado enviar no envelope com `platform` + `payload` contendo o **JSON bruto completo** recebido da Hotmart:

```json
{
  "platform": "hotmart",
  "payload": {
    "event": "PURCHASE_APPROVED",
    "creation_date": 1735420800000,
    "data": {
      "product": {
        "id": 123456,
        "name": "Nome do Produto"
      },
      "buyer": {
        "name": "Nome do Comprador",
        "email": "cliente@email.com"
      },
      "purchase": {
        "transaction": "HP1234567890",
        "status": "APPROVED",
        "approved_date": 1735420800000,
        "price": {
          "value": 97.00,
          "currency_value": "BRL"
        },
        "full_price": {
          "value": 97.00,
          "currency_value": "BRL"
        },
        "hotmart_fee": {
          "total": 9.89
        },
        "origin": {
          "utm_source": "FB",
          "utm_campaign": "Campanha Quiz|120210998877",
          "utm_medium": "Conjunto Aberto|120210998878",
          "utm_content": "Criativo 01|120210998879",
          "utm_term": "Instagram_Stories",
          "sck": "FB|120210998877|120210998878|120210998879"
        }
      }
    }
  }
}
```

### Opção B — Envio em lote (Para sincronizar histórico antigo)
Para importar vendas que já estão salvas no banco do ZapJords (recomendado enviar em lotes de **50 a 100 eventos** por requisição):

```json
{
  "events": [
    {
      "platform": "hotmart",
      "payload": { "...JSON bruto completo da Hotmart #1..." }
    },
    {
      "platform": "hotmart",
      "payload": { "...JSON bruto completo da Hotmart #2..." }
    }
  ]
}
```

---

## 4. Eventos da Hotmart Suportados

O LucroAds processa automaticamente os seguintes eventos do Webhook v2 da Hotmart:
- **Aprovados:** `PURCHASE_APPROVED`, `PURCHASE_COMPLETE`
- **Pendentes:** `PURCHASE_BILLET_PRINTED`, `PURCHASE_DELAYED`, `PURCHASE_PROTEST`
- **Reembolso / Chargeback:** `PURCHASE_REFUNDED`, `PURCHASE_CHARGEBACK`
- **Cancelados / Expirados:** `PURCHASE_CANCELED`, `PURCHASE_EXPIRED`

---

## 5. Respostas do LucroAds

- **Sucesso (`HTTP 200 OK`):**
```json
{
  "status": "received",
  "processed": 1,
  "failed": 0,
  "errors": []
}
```
> Em envios em lote, se 1 item tiver erro de formato, os demais são processados normalmente e apenas os itens com problema aparecem em `errors`.

- **Segredo inválido (`HTTP 401 Unauthorized`):**
```json
{
  "detail": "Segredo de integração ZapJords (X-ZAPJORDS-SECRET) inválido."
}
```

---

## 6. Garantias e Boas Práticas

1. **Idempotência total:** o LucroAds deduplica por `purchase.transaction`. Se o ZapJords reenviar o mesmo evento (por retry ou importação de histórico), o pedido é atualizado sem duplicar vendas.
2. **Proteção contra eventos fora de ordem:** se um evento antigo (ex.: `PURCHASE_BILLET_PRINTED`) chegar depois de `PURCHASE_APPROVED` ou `PURCHASE_REFUNDED`, o LucroAds mantém o status mais avançado.
3. **Preservar rastreamento:** envie o **JSON bruto completo** da Hotmart (especialmente `data.purchase.origin`, `data.purchase.tracking`, `sck` e `src`) — é a partir deles que o LucroAds atribui a venda até o nível de **Campanha, Conjunto e Anúncio** na Meta Ads.
4. **Resiliência no ZapJords:**
   - Se `LUCROADS_WEBHOOK_URL` ou `LUCROADS_WEBHOOK_SECRET` estiverem vazios, apenas ignore silenciosamente (sem erro).
   - Use timeout curto (ex.: `10s`) e logue falhas sem quebrar o webhook principal da Hotmart.

---

## 7. Exemplo Rápido de Função de Encaminhamento (Python / `httpx`)

```python
import logging
import os
from typing import Any, Dict

import httpx

logger = logging.getLogger(__name__)


async def forward_hotmart_event_to_lucroads(raw_hotmart_payload: Dict[str, Any]) -> None:
    url = os.getenv("LUCROADS_WEBHOOK_URL", "").strip()
    secret = os.getenv("LUCROADS_WEBHOOK_SECRET", "").strip()
    if not url or not secret:
        return

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                url,
                headers={"X-ZAPJORDS-SECRET": secret},
                json={"platform": "hotmart", "payload": raw_hotmart_payload},
            )
            if resp.status_code >= 400:
                logger.error(
                    "LucroAds recusou encaminhamento (%s): %s",
                    resp.status_code,
                    resp.text[:300],
                )
    except Exception as exc:
        logger.error("Erro ao encaminhar venda Hotmart para o LucroAds: %s", exc)
```

---

## 8. Teste Rápido via `curl`

```bash
curl -X POST http://localhost:8042/api/webhooks/zapjords \
  -H "Content-Type: application/json" \
  -H "X-ZAPJORDS-SECRET: SEU_SEGREDO_AQUI" \
  -d '{
    "platform": "hotmart",
    "payload": {
      "event": "PURCHASE_APPROVED",
      "data": {
        "product": { "id": 999, "name": "Produto Teste" },
        "purchase": {
          "transaction": "TESTE_ZJ_001",
          "price": { "value": 97.0, "currency_value": "BRL" },
          "origin": { "utm_source": "FB", "utm_campaign": "Campanha Teste|123" }
        }
      }
    }
  }'
```
