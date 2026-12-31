import json
import logging
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, Response, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import require_admin
from app.db.session import get_db
from app.models import McpToken, User
from app.services.mcp_service import (
    MCP_SCOPE_DEFINITIONS,
    authenticate_mcp_token,
    create_mcp_token,
    execute_mcp_tool,
    get_allowed_tools,
    list_mcp_tokens_paginated,
    serialize_mcp_token,
)

logger = logging.getLogger(__name__)
router = APIRouter(tags=["MCP"])


class McpTokenCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    scopes: List[str] = Field(min_length=1, max_length=10)
    expires_in_days: Optional[int] = Field(default=None)


def _resolve_public_mcp_url(request: Request) -> str:
    forwarded_proto = (request.headers.get("x-forwarded-proto") or "").split(",")[0].strip()
    forwarded_host = (request.headers.get("x-forwarded-host") or "").split(",")[0].strip()
    scheme = forwarded_proto or request.url.scheme
    host = forwarded_host or request.headers.get("host") or request.url.netloc
    return f"{scheme}://{host}/api/mcp"


@router.get("/mcp/info")
def get_mcp_info(
    request: Request,
    _admin: User = Depends(require_admin),
) -> Dict[str, Any]:
    mcp_url = _resolve_public_mcp_url(request)
    return {
        "mcp_url": mcp_url,
        "protocol": "Streamable HTTP (JSON-RPC 2.0)",
        "auth_header": "Authorization: Bearer <SEU_TOKEN_MCP>",
        "scopes": MCP_SCOPE_DEFINITIONS,
        "client_config_example": {
            "mcpServers": {
                "lucroads": {
                    "url": mcp_url,
                    "headers": {
                        "Authorization": "Bearer lcr_mcp_SEU_TOKEN_AQUI",
                    },
                }
            }
        },
    }


@router.get("/mcp/tokens")
def list_mcp_tokens_route(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
) -> Dict[str, Any]:
    return list_mcp_tokens_paginated(db=db, page=page, limit=limit)


@router.post("/mcp/tokens", status_code=status.HTTP_201_CREATED)
def create_mcp_token_route(
    payload: McpTokenCreateRequest,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
) -> Dict[str, Any]:
    try:
        record, plain_token = create_mcp_token(
            db=db,
            name=payload.name,
            scopes=payload.scopes,
            expires_in_days=payload.expires_in_days,
            created_by_user_id=current_admin.id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    return {
        "item": serialize_mcp_token(record),
        "plain_token": plain_token,
    }


@router.patch("/mcp/tokens/{token_id}/revoke")
def revoke_mcp_token_route(
    token_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
) -> Dict[str, Any]:
    record = db.query(McpToken).filter(McpToken.id == token_id).first()
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Token MCP não encontrado.")
    record.is_active = False
    db.commit()
    db.refresh(record)
    logger.info("Token MCP revogado: id=%s nome=%s", record.id, record.name)
    return {"item": serialize_mcp_token(record)}


@router.delete("/mcp/tokens/{token_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_mcp_token_route(
    token_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
) -> Response:
    record = db.query(McpToken).filter(McpToken.id == token_id).first()
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Token MCP não encontrado.")
    db.delete(record)
    db.commit()
    logger.info("Token MCP excluído: id=%s", token_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/mcp")
async def mcp_jsonrpc_endpoint(
    request: Request,
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> Any:
    """Endpoint MCP Streamable HTTP (JSON-RPC 2.0) autenticado via Bearer token."""
    raw_token = ""
    if authorization and authorization.lower().startswith("bearer "):
        raw_token = authorization[7:].strip()

    token_record = authenticate_mcp_token(db, raw_token)
    if not token_record:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token MCP inválido, revogado ou expirado.",
        )

    try:
        body = await request.json()
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Payload JSON-RPC inválido.") from exc

    if not isinstance(body, dict):
        raise HTTPException(status_code=400, detail="Requisição JSON-RPC deve ser um objeto.")

    rpc_id = body.get("id")
    method = str(body.get("method") or "")
    params = body.get("params") if isinstance(body.get("params"), dict) else {}

    def _ok(result: Any) -> Dict[str, Any]:
        return {"jsonrpc": "2.0", "id": rpc_id, "result": result}

    def _err(code: int, message: str) -> Dict[str, Any]:
        return {"jsonrpc": "2.0", "id": rpc_id, "error": {"code": code, "message": message}}

    if method == "initialize":
        return _ok(
            {
                "protocolVersion": "2024-11-05",
                "capabilities": {"tools": {}},
                "serverInfo": {"name": "lucroads-mcp", "version": "1.0.9"},
            }
        )

    if method == "notifications/initialized":
        return Response(status_code=status.HTTP_202_ACCEPTED)

    if method == "ping":
        return _ok({})

    if method == "tools/list":
        return _ok({"tools": get_allowed_tools(token_record.scopes)})

    if method == "tools/call":
        tool_name = str(params.get("name") or "")
        arguments = params.get("arguments") if isinstance(params.get("arguments"), dict) else {}
        try:
            result_data = await execute_mcp_tool(
                db=db,
                scopes=token_record.scopes,
                tool_name=tool_name,
                arguments=arguments,
            )
            return _ok(
                {
                    "content": [
                        {
                            "type": "text",
                            "text": json.dumps(result_data, ensure_ascii=False),
                        }
                    ],
                    "isError": False,
                }
            )
        except PermissionError as exc:
            return _err(-32003, str(exc))
        except (KeyError, ValueError, LookupError) as exc:
            return _err(-32602, str(exc))
        except Exception as exc:
            logger.error("Erro ao executar tool MCP '%s': %s", tool_name, exc, exc_info=True)
            return _err(-32000, "Erro interno ao executar ferramenta MCP.")

    return _err(-32601, f"Método MCP não suportado: {method}")
