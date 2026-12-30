import math
from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_admin
from app.core.timezone import resolve_date_range
from app.db.session import get_db
from app.models import Expense, FinanceSetting, Order, Product, User
from app.schemas.schemas import (
    ExpenseCreate,
    ExpenseOut,
    FinanceSettingOut,
    FinanceSettingUpdate,
    OrderOut,
    PaginatedResponse,
    ProductCostUpdate,
    ProductOut,
)

router = APIRouter(tags=["Financeiro, Pedidos e Despesas"])


@router.get("/finance/settings", response_model=FinanceSettingOut)
def get_finance_settings(
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> FinanceSettingOut:
    cfg = db.query(FinanceSetting).first()
    if not cfg:
        cfg = FinanceSetting(
            sales_tax_percent=0.0,
            default_gateway_fee_percent=0.0,
            default_product_cost_cents=0,
        )
        db.add(cfg)
        db.commit()
        db.refresh(cfg)
    return FinanceSettingOut.model_validate(cfg)


@router.put("/finance/settings", response_model=FinanceSettingOut)
def update_finance_settings(
    payload: FinanceSettingUpdate,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
) -> FinanceSettingOut:
    cfg = db.query(FinanceSetting).first()
    if not cfg:
        cfg = FinanceSetting()
        db.add(cfg)
    cfg.sales_tax_percent = payload.sales_tax_percent
    cfg.default_gateway_fee_percent = payload.default_gateway_fee_percent
    cfg.default_product_cost_cents = payload.default_product_cost_cents
    cfg.coproducer_shares_traffic = payload.coproducer_shares_traffic
    db.commit()
    db.refresh(cfg)
    return FinanceSettingOut.model_validate(cfg)


@router.get("/products", response_model=PaginatedResponse[ProductOut])
def list_products(
    search: Optional[str] = Query(default=None, max_length=255),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> PaginatedResponse[ProductOut]:
    q = db.query(Product)
    if search and search.strip():
        q = q.filter(Product.name.ilike(f"%{search.strip()}%"))
    total = q.count()
    items = (
        q.order_by(Product.name.asc(), Product.id.asc())
        .offset((page - 1) * limit)
        .limit(limit)
        .all()
    )
    return PaginatedResponse(
        items=[ProductOut.model_validate(i) for i in items],
        total=total,
        page=page,
        limit=limit,
        total_pages=max(1, math.ceil(total / limit)) if total > 0 else 1,
    )


@router.put("/products/{product_id}/cost", response_model=ProductOut)
def update_product_cost(
    product_id: int,
    payload: ProductCostUpdate,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
) -> ProductOut:
    prod = db.query(Product).filter(Product.id == product_id).first()
    if not prod:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Produto não encontrado.")
    prod.cost_cents = payload.cost_cents
    db.commit()
    db.refresh(prod)
    return ProductOut.model_validate(prod)


@router.get("/expenses", response_model=PaginatedResponse[ExpenseOut])
def list_expenses(
    preset: str = Query(default="this_month"),
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    search: Optional[str] = Query(default=None, max_length=255),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> PaginatedResponse[ExpenseOut]:
    dt_start, dt_end = resolve_date_range(preset, start_date, end_date)
    q = db.query(Expense).filter(Expense.expense_date >= dt_start, Expense.expense_date <= dt_end)
    if search and search.strip():
        q = q.filter(Expense.description.ilike(f"%{search.strip()}%"))
    total = q.count()
    items = (
        q.order_by(Expense.expense_date.desc(), Expense.id.desc())
        .offset((page - 1) * limit)
        .limit(limit)
        .all()
    )
    return PaginatedResponse(
        items=[ExpenseOut.model_validate(i) for i in items],
        total=total,
        page=page,
        limit=limit,
        total_pages=max(1, math.ceil(total / limit)) if total > 0 else 1,
    )


@router.post("/expenses", response_model=ExpenseOut, status_code=status.HTTP_201_CREATED)
def create_expense(
    payload: ExpenseCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
) -> ExpenseOut:
    exp = Expense(
        description=payload.description.strip(),
        category=payload.category.strip(),
        amount_cents=payload.amount_cents,
        expense_date=payload.expense_date,
        notes=payload.notes.strip() if payload.notes else None,
        created_by=current_user.id,
    )
    db.add(exp)
    db.commit()
    db.refresh(exp)
    return ExpenseOut.model_validate(exp)


@router.delete("/expenses/{expense_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_expense(
    expense_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
) -> None:
    exp = db.query(Expense).filter(Expense.id == expense_id).first()
    if not exp:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Despesa não encontrada.")
    db.delete(exp)
    db.commit()


@router.get("/orders", response_model=PaginatedResponse[OrderOut])
def list_orders(
    preset: str = Query(default="last_30d"),
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    status_filter: Optional[str] = Query(default=None, alias="status", max_length=32),
    product_id: Optional[int] = Query(default=None),
    search: Optional[str] = Query(default=None, max_length=255),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> PaginatedResponse[OrderOut]:
    dt_start, dt_end = resolve_date_range(preset, start_date, end_date)
    q = db.query(Order).filter(Order.order_date >= dt_start, Order.order_date <= dt_end)
    if status_filter and status_filter.lower() != "all":
        q = q.filter(Order.status == status_filter.lower())
    if product_id:
        q = q.filter(Order.product_id == product_id)
    if search and search.strip():
        term = f"%{search.strip()}%"
        q = q.filter(
            (Order.external_transaction_id.ilike(term))
            | (Order.product_name.ilike(term))
            | (Order.buyer_name.ilike(term))
            | (Order.utm_campaign.ilike(term))
        )
    total = q.count()
    items = (
        q.order_by(Order.ordered_at.desc(), Order.id.desc())
        .offset((page - 1) * limit)
        .limit(limit)
        .all()
    )
    return PaginatedResponse(
        items=[OrderOut.model_validate(i) for i in items],
        total=total,
        page=page,
        limit=limit,
        total_pages=max(1, math.ceil(total / limit)) if total > 0 else 1,
    )
