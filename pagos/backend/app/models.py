"""Modelo de datos mínimo y genérico.

La plantilla no gestiona usuarios: `user_id` es el identificador de tu
propio sistema de usuarios (texto, para admitir UUID, enteros, etc.).

Stripe es la fuente de verdad. Estas tablas son una copia local que se
mantiene sincronizada mediante webhooks, para consultar rápido el estado
(¿tiene este usuario una suscripción activa?) sin llamar a Stripe.
"""

from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class BillingCustomer(Base):
    """Relación 1:1 entre un usuario tuyo y un Customer de Stripe."""

    __tablename__ = "billing_customers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[str] = mapped_column(String(128), unique=True, index=True)
    stripe_customer_id: Mapped[str] = mapped_column(String(64), unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Payment(Base):
    """Pago único (PaymentIntent o Checkout en modo payment)."""

    __tablename__ = "payments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[str] = mapped_column(String(128), index=True)
    stripe_payment_intent_id: Mapped[str | None] = mapped_column(String(64), unique=True)
    stripe_checkout_session_id: Mapped[str | None] = mapped_column(String(128), unique=True)
    price_id: Mapped[str | None] = mapped_column(String(64))
    quantity: Mapped[int] = mapped_column(Integer, default=1)
    # Importe en la unidad mínima de la moneda (céntimos para EUR).
    amount: Mapped[int | None] = mapped_column(Integer)
    currency: Mapped[str | None] = mapped_column(String(3))
    # pending | processing | succeeded | failed | canceled | refunded | partially_refunded
    status: Mapped[str] = mapped_column(String(32), default="pending")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=utcnow
    )


class Subscription(Base):
    __tablename__ = "subscriptions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[str] = mapped_column(String(128), index=True)
    stripe_subscription_id: Mapped[str] = mapped_column(String(64), unique=True)
    stripe_customer_id: Mapped[str] = mapped_column(String(64), index=True)
    price_id: Mapped[str | None] = mapped_column(String(64))
    # Estados de Stripe: incomplete, incomplete_expired, trialing, active,
    # past_due, canceled, unpaid, paused
    status: Mapped[str] = mapped_column(String(32))
    current_period_end: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cancel_at_period_end: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=utcnow
    )


class StripeEvent(Base):
    """Registro de eventos de webhook ya procesados (idempotencia).

    Stripe puede entregar el mismo evento más de una vez. La clave primaria
    es el ID del evento: un segundo intento de insertarlo falla y el evento
    se ignora.
    """

    __tablename__ = "stripe_events"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    type: Mapped[str] = mapped_column(String(128))
    livemode: Mapped[bool] = mapped_column(Boolean)
    processed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
