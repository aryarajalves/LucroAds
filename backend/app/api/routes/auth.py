import hashlib
import logging
from typing import Any, Dict

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.security import create_access_token, hash_password, needs_rehash, verify_password
from app.core.timezone import now_business
from app.db.session import get_db
from app.models import PasswordResetToken, User
from app.schemas.schemas import LoginRequest, ResetPasswordConfirmRequest, TokenResponse, UserOut

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/auth", tags=["Autenticação"])


def _is_expired(expires_at) -> bool:
    now_sp = now_business()
    if expires_at.tzinfo is None:
        return now_sp.replace(tzinfo=None) > expires_at
    return now_sp > expires_at


def _find_valid_reset_token(db: Session, raw_token: str) -> tuple[PasswordResetToken, User]:
    token_hash = hashlib.sha256(raw_token.strip().encode("utf-8")).hexdigest()
    rec = db.query(PasswordResetToken).filter(PasswordResetToken.token_hash == token_hash).first()
    if not rec:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Link de redefinição inválido. Solicite um novo link ao administrador.",
        )
    if rec.used_at is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Este link já foi utilizado ou substituído. Solicite um novo link.",
        )
    if _is_expired(rec.expires_at):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Este link expirou (validade de 24 horas). Solicite um novo link.",
        )
    user = db.query(User).filter(User.id == rec.user_id).first()
    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Usuário inativo ou não encontrado.",
        )
    return rec, user


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> TokenResponse:
    email_norm = payload.email.strip().lower()
    user = db.query(User).filter(User.email == email_norm).first()

    if not user or not user.is_active or not verify_password(payload.password, user.password_hash):
        logger.warning("Tentativa de login inválida para o e-mail %s.", email_norm)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="E-mail ou senha inválidos.",
        )

    if needs_rehash(user.password_hash):
        user.password_hash = hash_password(payload.password)
        db.commit()

    token = create_access_token(subject=str(user.id), role=user.role)
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.get("/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)) -> UserOut:
    return UserOut.model_validate(current_user)


@router.get("/reset-password/validate")
def validate_reset_password_token(
    token: str = Query(..., min_length=16, max_length=256),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Valida um link de redefinição de senha antes de exibir o formulário ao usuário."""
    rec, user = _find_valid_reset_token(db, token)
    return {
        "valid": True,
        "user_name": user.name,
        "user_email": user.email,
        "expires_at": rec.expires_at.isoformat(),
    }


@router.post("/reset-password/confirm")
def confirm_reset_password(
    payload: ResetPasswordConfirmRequest,
    db: Session = Depends(get_db),
) -> Dict[str, str]:
    """Redefine a senha do usuário usando Argon2id e invalida o token (uso único)."""
    rec, user = _find_valid_reset_token(db, payload.token)
    user.password_hash = hash_password(payload.new_password)
    rec.used_at = now_business()
    db.commit()
    logger.info("Senha redefinida via link temporário para user_id=%s.", user.id)
    return {"detail": "Senha redefinida com sucesso! Você já pode entrar com sua nova senha."}
