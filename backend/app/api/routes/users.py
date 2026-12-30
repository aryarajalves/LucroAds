import hashlib
import logging
import math
import secrets
from datetime import timedelta
from typing import Any, Dict, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import case
from sqlalchemy.orm import Session

from app.api.deps import require_admin
from app.core.security import hash_password
from app.core.timezone import now_business
from app.db.session import get_db
from app.models import PasswordResetToken, User
from app.schemas.schemas import PaginatedResponse, UserCreate, UserOut, UserUpdate

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/users", tags=["Gestão de Usuários"])

ALLOWED_PERMISSION_KEYS = ("resumo", "meta", "pedidos", "configuracoes")


def _sanitize_permissions(raw: Optional[dict], role: str) -> dict:
    if role == "admin":
        defaults = {k: True for k in ALLOWED_PERMISSION_KEYS}
    else:
        defaults = {
            "resumo": True,
            "meta": True,
            "pedidos": False,
            "configuracoes": False,
        }
    if not raw:
        return defaults
    return {k: bool(raw.get(k, defaults[k])) for k in ALLOWED_PERMISSION_KEYS}


@router.get("", response_model=PaginatedResponse[UserOut])
def list_users(
    search: Optional[str] = Query(default=None, max_length=255),
    role: Optional[str] = Query(default=None, max_length=32),
    sort: Literal["recent", "oldest", "name"] = Query(default="recent"),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
) -> PaginatedResponse[UserOut]:
    q = db.query(User)
    if search and search.strip():
        term = f"%{search.strip()}%"
        q = q.filter(
            (User.name.ilike(term))
            | (User.email.ilike(term))
            | (User.whatsapp.ilike(term))
        )
    if role and role.lower() != "all":
        q = q.filter(User.role == role.lower())

    total = q.count()

    # Super Admin SEMPRE listado em primeiro lugar
    super_first = case((User.role == "super_admin", 0), else_=1)
    if sort == "oldest":
        order_cols = (super_first.asc(), User.created_at.asc(), User.id.asc())
    elif sort == "name":
        order_cols = (super_first.asc(), User.name.asc(), User.id.asc())
    else:
        order_cols = (super_first.asc(), User.created_at.desc(), User.id.desc())

    items = q.order_by(*order_cols).offset((page - 1) * limit).limit(limit).all()

    return PaginatedResponse(
        items=[UserOut.model_validate(u) for u in items],
        total=total,
        page=page,
        limit=limit,
        total_pages=max(1, math.ceil(total / limit)) if total > 0 else 1,
    )


@router.post("", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def create_user(
    payload: UserCreate,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
) -> UserOut:
    email_norm = payload.email.strip().lower()
    if db.query(User).filter(User.email == email_norm).first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Já existe um usuário cadastrado com este e-mail.",
        )

    user = User(
        name=payload.name.strip(),
        email=email_norm,
        whatsapp=payload.whatsapp.strip() if payload.whatsapp and payload.whatsapp.strip() else None,
        password_hash=hash_password(payload.password),
        role=payload.role,
        permissions=_sanitize_permissions(payload.permissions, payload.role),
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    logger.info(
        "Usuário criado: id=%s role=%s por admin_id=%s",
        user.id,
        user.role,
        current_admin.id,
    )
    return UserOut.model_validate(user)


@router.put("/{user_id}", response_model=UserOut)
def update_user(
    user_id: int,
    payload: UserUpdate,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
) -> UserOut:
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Usuário não encontrado.")

    if user.role == "super_admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="O usuário Super Admin é protegido e não pode ser editado.",
        )

    if payload.email is not None:
        email_norm = payload.email.strip().lower()
        conflict = db.query(User).filter(User.email == email_norm, User.id != user.id).first()
        if conflict:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Já existe outro usuário cadastrado com este e-mail.",
            )
        user.email = email_norm

    if payload.name is not None:
        user.name = payload.name.strip()
    if payload.whatsapp is not None:
        user.whatsapp = payload.whatsapp.strip() or None
    if payload.role is not None:
        user.role = payload.role
    if payload.permissions is not None:
        user.permissions = _sanitize_permissions(payload.permissions, user.role)
    if payload.is_active is not None:
        user.is_active = payload.is_active
    if payload.password:
        user.password_hash = hash_password(payload.password)

    db.commit()
    db.refresh(user)
    logger.info("Usuário atualizado: id=%s por admin_id=%s", user.id, current_admin.id)
    return UserOut.model_validate(user)


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(
    user_id: int,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
) -> None:
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Usuário não encontrado.")

    if user.role == "super_admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="O usuário Super Admin é protegido e não pode ser excluído.",
        )

    if user.id == current_admin.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Você não pode excluir sua própria conta.",
        )

    db.delete(user)
    db.commit()
    logger.info("Usuário excluído: id=%s por admin_id=%s", user_id, current_admin.id)


@router.post("/{user_id}/reset-password-link")
def generate_password_reset_link(
    user_id: int,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
) -> Dict[str, Any]:
    """Gera link temporário (24h, uso único) para o usuário redefinir a própria senha."""
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Usuário não encontrado.")

    if user.role == "super_admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="O usuário Super Admin é protegido e não pode ter senha redefinida por link.",
        )

    now_sp = now_business()
    # Invalida links pendentes anteriores deste usuário
    (
        db.query(PasswordResetToken)
        .filter(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.used_at.is_(None),
        )
        .update({"used_at": now_sp}, synchronize_session=False)
    )

    raw_token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
    expires_at = now_sp + timedelta(hours=24)

    db.add(
        PasswordResetToken(
            user_id=user.id,
            token_hash=token_hash,
            expires_at=expires_at,
        )
    )
    db.commit()

    logger.info(
        "Link de redefinição de senha gerado para user_id=%s por admin_id=%s (expira em 24h).",
        user.id,
        current_admin.id,
    )
    return {
        "token": raw_token,
        "reset_path": f"/redefinir-senha?token={raw_token}",
        "expires_at": expires_at.isoformat(),
        "user_name": user.name,
        "user_email": user.email,
        "whatsapp": user.whatsapp,
    }
