from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import CurrentUser, get_current_user
from app.db import get_db
from app.models import Subscription
from app.schemas import SubscriptionStatusResponse

router = APIRouter(prefix="/suscripciones", tags=["suscripciones"])

# Política de acceso: qué estados de Stripe dan acceso al servicio.
# Añade "past_due" si quieres dar un periodo de gracia mientras Stripe
# reintenta el cobro (Configuración > Billing > Reintentos inteligentes).
ACCESS_STATUSES = frozenset({"active", "trialing"})


def has_access(sub: Subscription | None, now: datetime | None = None) -> bool:
    if sub is None or sub.status not in ACCESS_STATUSES:
        return False
    if sub.current_period_end is None:
        return True
    now = now or datetime.now(timezone.utc)
    end = sub.current_period_end
    if end.tzinfo is None:  # SQLite en tests no guarda zona horaria
        end = end.replace(tzinfo=timezone.utc)
    return end > now


@router.get("/estado", response_model=SubscriptionStatusResponse)
def subscription_status(
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SubscriptionStatusResponse:
    sub = db.scalar(
        select(Subscription)
        .where(Subscription.user_id == user.id)
        .order_by(Subscription.updated_at.desc(), Subscription.id.desc())
        .limit(1)
    )
    return SubscriptionStatusResponse(
        has_access=has_access(sub),
        status=sub.status if sub else None,
        price_id=sub.price_id if sub else None,
        current_period_end=sub.current_period_end if sub else None,
        cancel_at_period_end=sub.cancel_at_period_end if sub else False,
    )
