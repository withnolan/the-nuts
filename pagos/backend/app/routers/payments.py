"""Endpoints de pago: Checkout y portal de cliente."""

import time
import uuid

import stripe
from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import CurrentUser, get_current_user
from app.config import Settings, get_settings
from app.db import get_db
from app.models import Payment, Subscription
from app.schemas import (
    CheckoutResponse,
    PaymentOut,
    PortalResponse,
    PublicConfigResponse,
    PurchaseRequest,
)
from app.services.catalog import get_price
from app.services.customers import get_customer_id, get_or_create_customer_id
from app.stripe_client import get_stripe, stripe_error_to_http

router = APIRouter(prefix="/pagos", tags=["pagos"])

# Estados en los que el usuario ya tiene una suscripción "viva": no se le deja
# crear otra; se le manda al portal para cambiar de plan o cancelar.
LIVE_SUBSCRIPTION_STATUSES = ("trialing", "active", "past_due", "unpaid", "paused")


def _idempotency_key(prefix: str, user_id: str, raw: str | None) -> str | None:
    """Clave de idempotencia aportada por el cliente, validada y acotada al usuario."""
    if raw is None:
        return None
    try:
        parsed = uuid.UUID(raw)
    except ValueError:
        raise HTTPException(status_code=400, detail="Idempotency-Key debe ser un UUID") from None
    return f"{prefix}:{user_id}:{parsed}"


def _check_quantity(settings: Settings, quantity: int) -> None:
    if quantity > settings.max_quantity:
        raise HTTPException(status_code=400, detail="Cantidad no permitida")


@router.get("/config", response_model=PublicConfigResponse)
def public_config(settings: Settings = Depends(get_settings)) -> PublicConfigResponse:
    """Datos públicos que necesita el cliente. Nunca devuelve secretos."""
    return PublicConfigResponse(
        publishable_key=settings.stripe_publishable_key,
        merchant_display_name=settings.merchant_display_name,
        price_ids=settings.stripe_allowed_price_ids,
    )


@router.post("/checkout", response_model=CheckoutResponse)
def create_checkout_session(
    body: PurchaseRequest,
    user: CurrentUser = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
    client: stripe.StripeClient = Depends(get_stripe),
    db: Session = Depends(get_db),
    idempotency_key: str | None = Header(default=None),
) -> CheckoutResponse:
    """Crea una sesión de Stripe Checkout (página alojada por Stripe).

    - Precio único  -> mode=payment
    - Precio recurrente -> mode=subscription
    """
    _check_quantity(settings, body.quantity)
    price = get_price(client, settings, body.price_id)
    mode = "subscription" if price.recurring else "payment"

    if mode == "subscription":
        live = db.scalar(
            select(Subscription.id).where(
                Subscription.user_id == user.id,
                Subscription.status.in_(LIVE_SUBSCRIPTION_STATUSES),
            )
        )
        if live:
            raise HTTPException(
                status_code=409,
                detail="Ya tienes una suscripción. Gestiónala desde el portal de cliente.",
            )

    customer_id = get_or_create_customer_id(db, client, user)
    metadata = {"user_id": user.id, "price_id": price.id}
    base = settings.app_return_url
    params: stripe.params.checkout.SessionCreateParams = {
        "mode": mode,
        "ui_mode": "hosted_page",
        "customer": customer_id,
        "client_reference_id": user.id,
        "line_items": [{"price": price.id, "quantity": body.quantity}],
        # La página de éxito NO confirma el pago: solo informa. La confirmación
        # llega siempre por webhook (checkout.session.completed).
        "success_url": f"{base}/exito",
        "cancel_url": f"{base}/cancelado",
        "metadata": metadata,
        # Mínimo permitido por Stripe: 30 minutos.
        "expires_at": int(time.time()) + 31 * 60,
        # Sin "payment_method_types": los métodos de pago se gestionan desde el
        # panel de Stripe (métodos de pago dinámicos). Ese parámetro ya no
        # existe en las versiones recientes de la API.
    }
    if mode == "subscription":
        params["subscription_data"] = {"metadata": metadata}
    else:
        params["payment_intent_data"] = {"metadata": metadata}

    options: stripe.RequestOptions = {}
    key = _idempotency_key("checkout", user.id, idempotency_key)
    if key:
        options["idempotency_key"] = key

    try:
        session = client.v1.checkout.sessions.create(params, options=options)
    except stripe.StripeError as exc:
        raise stripe_error_to_http(exc, "checkout.sessions.create") from None

    if mode == "payment" and not db.scalar(
        select(Payment.id).where(Payment.stripe_checkout_session_id == session.id)
    ):
        db.add(
            Payment(
                user_id=user.id,
                stripe_checkout_session_id=session.id,
                price_id=price.id,
                quantity=body.quantity,
                amount=price.unit_amount * body.quantity,
                currency=price.currency,
                status="pending",
            )
        )
        db.commit()

    if not session.url:
        raise HTTPException(status_code=502, detail="Stripe no devolvió la URL de pago")
    return CheckoutResponse(url=session.url, session_id=session.id)


@router.post("/portal", response_model=PortalResponse)
def create_portal_session(
    user: CurrentUser = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
    client: stripe.StripeClient = Depends(get_stripe),
    db: Session = Depends(get_db),
) -> PortalResponse:
    """Portal de cliente de Stripe: cambiar tarjeta, ver facturas, cancelar o cambiar de plan.

    Qué se puede hacer en el portal se configura en el panel de Stripe
    (Configuración > Billing > Portal de cliente).
    """
    customer_id = get_customer_id(db, user.id)
    if not customer_id:
        raise HTTPException(status_code=404, detail="Todavía no tienes datos de facturación")
    try:
        portal = client.v1.billing_portal.sessions.create(
            {"customer": customer_id, "return_url": f"{settings.app_return_url}/portal"}
        )
    except stripe.StripeError as exc:
        raise stripe_error_to_http(exc, "billing_portal.sessions.create") from None
    return PortalResponse(url=portal.url)


@router.get("/mis-pagos", response_model=list[PaymentOut])
def my_payments(
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[Payment]:
    return list(
        db.scalars(select(Payment).where(Payment.user_id == user.id).order_by(Payment.id.desc()).limit(50))
    )
