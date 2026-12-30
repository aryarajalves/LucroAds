from datetime import date, datetime
import re
from typing import Any, Dict, Generic, List, Literal, Optional, TypeVar

from pydantic import BaseModel, ConfigDict, Field, field_validator

T = TypeVar("T")
EMAIL_PATTERN = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"


def validate_strong_password(password: str) -> str:
    if len(password) < 12:
        raise ValueError("A senha deve ter no mínimo 12 caracteres.")
    if not re.search(r"[A-Z]", password):
        raise ValueError("A senha deve conter pelo menos 1 letra maiúscula.")
    if not re.search(r"[a-z]", password):
        raise ValueError("A senha deve conter pelo menos 1 letra minúscula.")
    if not re.search(r"\d", password):
        raise ValueError("A senha deve conter pelo menos 1 número.")
    if not re.search(r"[^A-Za-z0-9]", password):
        raise ValueError("A senha deve conter pelo menos 1 caractere especial.")
    return password


class PaginatedResponse(BaseModel, Generic[T]):
    items: List[T]
    total: int
    page: int
    limit: int
    total_pages: int


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=255, pattern=EMAIL_PATTERN)
    password: str = Field(..., min_length=1, max_length=128)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    email: str
    whatsapp: Optional[str] = None
    role: str
    permissions: Dict[str, Any] = Field(default_factory=dict)
    is_active: bool
    created_at: Optional[datetime] = None


class UserCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=5, max_length=255, pattern=EMAIL_PATTERN)
    whatsapp: Optional[str] = Field(default=None, max_length=32)
    password: str = Field(..., min_length=12, max_length=128)
    # Proibido criar outro super_admin: apenas admin ou user
    role: Literal["admin", "user"] = "user"
    permissions: Dict[str, bool] = Field(default_factory=dict)

    @field_validator("password")
    @classmethod
    def check_password_strength(cls, v: str) -> str:
        return validate_strong_password(v)


class UserUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    email: Optional[str] = Field(default=None, min_length=5, max_length=255, pattern=EMAIL_PATTERN)
    whatsapp: Optional[str] = Field(default=None, max_length=32)
    password: Optional[str] = Field(default=None, min_length=12, max_length=128)
    role: Optional[Literal["admin", "user"]] = None
    permissions: Optional[Dict[str, bool]] = None
    is_active: Optional[bool] = None

    @field_validator("password")
    @classmethod
    def check_optional_password_strength(cls, v: Optional[str]) -> Optional[str]:
        if v is None or v == "":
            return None
        return validate_strong_password(v)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class FinanceSettingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    sales_tax_percent: float
    default_gateway_fee_percent: float
    default_product_cost_cents: int
    coproducer_shares_traffic: bool = False
    updated_at: Optional[datetime] = None


class FinanceSettingUpdate(BaseModel):
    sales_tax_percent: float = Field(..., ge=0.0, le=100.0)
    default_gateway_fee_percent: float = Field(..., ge=0.0, le=100.0)
    default_product_cost_cents: int = Field(..., ge=0, le=100_000_000)
    coproducer_shares_traffic: bool = False


class ProductOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    platform: str
    external_id: str
    name: str
    cost_cents: int


class ProductCostUpdate(BaseModel):
    cost_cents: int = Field(..., ge=0, le=100_000_000)


class ExpenseCreate(BaseModel):
    description: str = Field(..., min_length=2, max_length=255)
    category: str = Field(default="Geral", min_length=1, max_length=64)
    amount_cents: int = Field(..., gt=0, le=100_000_000_00)
    expense_date: date
    notes: Optional[str] = Field(default=None, max_length=1000)


class ExpenseOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    description: str
    category: str
    amount_cents: int
    expense_date: date
    notes: Optional[str] = None
    created_at: Optional[datetime] = None


class OrderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    platform: str
    external_transaction_id: str
    product_id: Optional[int] = None
    product_name: str
    buyer_name: Optional[str] = None
    buyer_email: Optional[str] = None
    status: str
    gross_amount_cents: int
    net_amount_cents: int
    platform_fee_cents: int
    currency: str
    utm_source: Optional[str] = None
    utm_medium: Optional[str] = None
    utm_campaign: Optional[str] = None
    utm_content: Optional[str] = None
    utm_term: Optional[str] = None
    sck: Optional[str] = None
    src: Optional[str] = None
    attributed_campaign_id: Optional[int] = None
    attributed_ad_set_id: Optional[int] = None
    attributed_ad_id: Optional[int] = None
    order_date: date
    ordered_at: Optional[datetime] = None


class IntegrationStatusOut(BaseModel):
    platform: str
    is_connected: bool
    has_env_credentials: bool
    masked_token: Optional[str] = None
    ad_account_ids: Optional[str] = None
    last_sync_at: Optional[datetime] = None
    last_error: Optional[str] = None
    webhook_url: Optional[str] = None
    accounts_count: int = 0


class MetaConfigUpdate(BaseModel):
    access_token: Optional[str] = Field(default=None, max_length=1024)
    ad_account_ids: Optional[str] = Field(default=None, max_length=1024)


class HotmartConfigUpdate(BaseModel):
    hottok: str = Field(..., min_length=4, max_length=255)


class ZapJordsConfigUpdate(BaseModel):
    webhook_secret: str = Field(..., min_length=6, max_length=255)


class SyncMetaRequest(BaseModel):
    days_back: int = Field(default=7, ge=1, le=90)


class MetaEntityUpdateRequest(BaseModel):
    status: Optional[Literal["ACTIVE", "PAUSED"]] = None
    daily_budget_cents: Optional[int] = Field(default=None, ge=100, le=100_000_000)


class MetaCampaignLocalUpdateRequest(BaseModel):
    category: Optional[Literal["sales", "leads", "content"]] = None
    is_hidden: Optional[bool] = None


class ResetPasswordConfirmRequest(BaseModel):
    token: str = Field(..., min_length=16, max_length=256)
    new_password: str = Field(..., min_length=12, max_length=128)

    @field_validator("new_password")
    @classmethod
    def validate_strong_password(cls, value: str) -> str:
        if len(value) < 12:
            raise ValueError("A senha deve ter no mínimo 12 caracteres.")
        if not re.search(r"[A-Z]", value):
            raise ValueError("A senha deve conter pelo menos uma letra maiúscula.")
        if not re.search(r"[a-z]", value):
            raise ValueError("A senha deve conter pelo menos uma letra minúscula.")
        if not re.search(r"\d", value):
            raise ValueError("A senha deve conter pelo menos um número.")
        if not re.search(r"[^A-Za-z0-9]", value):
            raise ValueError("A senha deve conter pelo menos um caractere especial.")
        return value
