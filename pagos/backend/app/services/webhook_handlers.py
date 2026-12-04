"""Procesado de eventos de webhook de Stripe.

Principios:
1. Idempotencia: cada evento se registra en `stripe_events` dentro de la
   misma transacción que sus efectos. Si llega repetido, se ignora.
2. Orden: Stripe no garantiza el orden de entrega. Para suscripciones,
   PaymentIntents y cargos se vuelve a leer el objeto en Stripe (fuente de
   verdad) en lugar de confiar en la foto que trae el evento.
3. Tolerancia: eventos de objetos que no conocemos (p. ej. los lanzados con
   `stripe trigger`) se registran y se ignoran sin error.
4. Errores: si algo falla, se deshace la transacción y se devuelve 500 para
   que Stripe reintente (lo hace durante hasta 3 días).
"""

import logging
from collections.abc import Callable
from datetime import datetime, timezone
from typing import Any

import stripe
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import BillingCustomer, Payment, StripeEvent, Subscription

logger = logging.getLogger("pagos.webhooks")

Handler = Callable[[Session, stripe.StripeClient, dict[str, Any]], None]


# ---------------------------------------------------------------- utilidades


def _id(value: Any) -> str | None:
    """Devuelve el ID tanto si el campo viene como texto como si viene expandido."""
    if value is None:
        return None
    if isinstance(value, str):
        return value
    return value.get("id")


def _ts(value: int | None) -> datetime | None:
    return datetime.fromtimestamp(value, tz=timezone.utc) if value else None


def _metadata(obj: dict[str, Any]) -> dict[str, str]:
    md = obj.get("metadata") or {}
    return {k: str(v) for k, v in dict(md).items()}


def _user_for_customer(db: Session, customer_id: str | None) -> str | None:
    if not customer_id:
        return None
    return db.scalar(select(BillingCustomer.user_id).where(BillingCustomer.stripe_customer_id == customer_id))


_PI_STATUS_MAP = {
    "succeeded": "succeeded",
    "processing": "processing",
    "canceled": "canceled",
    "requires_capture": "processing",
    "requires_action": "pending",
    "requires_confirmation": "pending",
}
_FINAL_REFUND_STATUSES = ("refunded", "partially_refunded")


# -------------------------------------------------------------- suscripciones


def sync_subscription(
    db: Session, client: stripe.StripeClient, subscription_id: str, fallback_user_id: str | None = None
) -> None:
    """Copia a la base de datos el estado ACTUAL de la suscripción en Stripe."""
    sub = client.v1.subscriptions.retrieve(subscription_id).to_dict()
    customer_id = _id(sub.get("customer"))
    user_id = _metadata(sub).get("user_id") or fallback_user_id or _user_for_customer(db, customer_id)
    if not user_id or not customer_id:
        logger.info("Suscripción %s sin usuario asociado: se ignora", subscription_id)
        return

    items = (sub.get("items") or {}).get("data") or []
    first = items[0] if items else None
    price_id = _id(first.get("price")) if first else None
    # Desde la API 2025-03-31 el periodo vive en cada item, no en la suscripción.
    period_end = _ts(first.get("current_period_end")) if first else None

    row = db.scalar(select(Subscription).where(Subscription.stripe_subscription_id == sub["id"]))
    if row is None:
        row = Subscription(stripe_subscription_id=sub["id"], user_id=user_id)
        db.add(row)
    row.stripe_customer_id = customer_id
    row.status = sub["status"]
    row.price_id = price_id
    row.current_period_end = period_end
    row.cancel_at_period_end = bool(sub.get("cancel_at_period_end"))
    db.flush()


def on_subscription_event(db: Session, client: stripe.StripeClient, obj: dict[str, Any]) -> None:
    sync_subscription(db, client, obj["id"])


def on_invoice_event(db: Session, client: stripe.StripeClient, obj: dict[str, Any]) -> None:
    """invoice.paid / invoice.payment_failed.

    Punto de enganche para notificar al usuario (email de recibo, aviso de
    tarjeta caducada...). Aquí solo se resincroniza la suscripción.
    """
    parent = obj.get("parent") or {}
    details = parent.get("subscription_details") or {}
    subscription_id = _id(details.get("subscription"))
    if subscription_id:
        sync_subscription(db, client, subscription_id)


# ------------------------------------------------------------------ Checkout


def on_checkout_completed(db: Session, client: stripe.StripeClient, obj: dict[str, Any]) -> None:
    md = _metadata(obj)
    user_id = obj.get("client_reference_id") or md.get("user_id")
    mode = obj.get("mode")

    if mode == "subscription":
        subscription_id = _id(obj.get("subscription"))
        if subscription_id:
            sync_subscription(db, client, subscription_id, fallback_user_id=user_id)
        return

    if mode != "payment":
        return
    row = db.scalar(select(Payment).where(Payment.stripe_checkout_session_id == obj["id"]))
    if row is None:
        if not user_id:
            logger.info("Checkout %s sin usuario asociado: se ignora", obj["id"])
            return
        row = Payment(user_id=user_id, stripe_checkout_session_id=obj["id"], price_id=md.get("price_id"))
        db.add(row)
    row.stripe_payment_intent_id = _id(obj.get("payment_intent")) or row.stripe_payment_intent_id
    row.amount = obj.get("amount_total") if obj.get("amount_total") is not None else row.amount
    row.currency = obj.get("currency") or row.currency
    if row.status not in _FINAL_REFUND_STATUSES:
        # "unpaid" en un completed = método de pago asíncrono (p. ej. SEPA):
        # el resultado llegará con async_payment_succeeded / _failed.
        paid = obj.get("payment_status") in ("paid", "no_payment_required")
        row.status = "succeeded" if paid else "processing"
    db.flush()


def _set_checkout_status(db: Session, session_id: str, status: str) -> None:
    row = db.scalar(select(Payment).where(Payment.stripe_checkout_session_id == session_id))
    if row and row.status not in _FINAL_REFUND_STATUSES and row.status != "succeeded":
        row.status = status
        db.flush()


def on_checkout_async_succeeded(db: Session, client: stripe.StripeClient, obj: dict[str, Any]) -> None:
    row = db.scalar(select(Payment).where(Payment.stripe_checkout_session_id == obj["id"]))
    if row and row.status not in _FINAL_REFUND_STATUSES:
        row.status = "succeeded"
        db.flush()


def on_checkout_async_failed(db: Session, client: stripe.StripeClient, obj: dict[str, Any]) -> None:
    _set_checkout_status(db, obj["id"], "failed")


def on_checkout_expired(db: Session, client: stripe.StripeClient, obj: dict[str, Any]) -> None:
    _set_checkout_status(db, obj["id"], "canceled")


# --------------------------------------- PaymentIntents (formulario propio)


def on_payment_intent_event(db: Session, client: stripe.StripeClient, obj: dict[str, Any]) -> None:
    row = db.scalar(select(Payment).where(Payment.stripe_payment_intent_id == obj["id"]))
    if row is None or row.stripe_checkout_session_id:
        # Desconocido, o pertenece a un Checkout (se gestiona con checkout.session.*).
        return
    intent = client.v1.payment_intents.retrieve(obj["id"]).to_dict()
    status = intent["status"]
    if status == "requires_payment_method":
        new = "failed" if intent.get("last_payment_error") else "pending"
    else:
        new = _PI_STATUS_MAP.get(status, row.status)
    if row.status in _FINAL_REFUND_STATUSES:
        return
    row.status = new
    if status == "succeeded" and intent.get("amount_received") is not None:
        row.amount = intent["amount_received"]
    db.flush()


# --------------------------------------------------- reembolsos y disputas


def on_charge_refunded(db: Session, client: stripe.StripeClient, obj: dict[str, Any]) -> None:
    pi_id = _id(obj.get("payment_intent"))
    if not pi_id:
        return
    row = db.scalar(select(Payment).where(Payment.stripe_payment_intent_id == pi_id))
    if row is None:
        return
    charge = client.v1.charges.retrieve(obj["id"]).to_dict()
    refunded = charge.get("amount_refunded") or 0
    row.status = "refunded" if refunded >= charge["amount"] else "partially_refunded"
    db.flush()


def on_dispute_created(db: Session, client: stripe.StripeClient, obj: dict[str, Any]) -> None:
    # Conecta aquí tu sistema de alertas: una disputa tiene plazo para responder.
    logger.warning(
        "DISPUTA abierta: dispute=%s payment_intent=%s importe=%s %s motivo=%s",
        obj.get("id"),
        _id(obj.get("payment_intent")),
        obj.get("amount"),
        obj.get("currency"),
        obj.get("reason"),
    )


def on_customer_deleted(db: Session, client: stripe.StripeClient, obj: dict[str, Any]) -> None:
    row = db.scalar(select(BillingCustomer).where(BillingCustomer.stripe_customer_id == obj["id"]))
    if row:
        db.delete(row)
        db.flush()


# ------------------------------------------------------------------ registro

HANDLERS: dict[str, Handler] = {
    "checkout.session.completed": on_checkout_completed,
    "checkout.session.async_payment_succeeded": on_checkout_async_succeeded,
    "checkout.session.async_payment_failed": on_checkout_async_failed,
    "checkout.session.expired": on_checkout_expired,
    "payment_intent.succeeded": on_payment_intent_event,
    "payment_intent.processing": on_payment_intent_event,
    "payment_intent.payment_failed": on_payment_intent_event,
    "payment_intent.canceled": on_payment_intent_event,
    "customer.subscription.created": on_subscription_event,
    "customer.subscription.updated": on_subscription_event,
    "customer.subscription.deleted": on_subscription_event,
    "customer.subscription.paused": on_subscription_event,
    "customer.subscription.resumed": on_subscription_event,
    "invoice.paid": on_invoice_event,
    "invoice.payment_failed": on_invoice_event,
    "charge.refunded": on_charge_refunded,
    "charge.dispute.created": on_dispute_created,
    "customer.deleted": on_customer_deleted,
}

HANDLED_EVENT_TYPES = sorted(HANDLERS)


def process_event(db: Session, client: stripe.StripeClient, event: stripe.Event) -> str:
    """Procesa un evento ya verificado. Devuelve processed | duplicate | ignored."""
    handler = HANDLERS.get(event.type)
    if handler is None:
        return "ignored"

    db.add(StripeEvent(id=event.id, type=event.type, livemode=bool(event.livemode)))
    try:
        db.flush()  # falla si el evento ya se procesó (clave primaria)
    except IntegrityError:
        db.rollback()
        logger.info("Evento duplicado %s (%s): se ignora", event.id, event.type)
        return "duplicate"

    try:
        # Los objetos del SDK (v13+) no son dict: se convierten para leerlos con .get().
        handler(db, client, event.data.object.to_dict())
        db.commit()
    except Exception:
        db.rollback()
        logger.exception("Error procesando el evento %s (%s)", event.id, event.type)
        raise
    logger.info("Evento procesado %s (%s)", event.id, event.type)
    return "processed"
