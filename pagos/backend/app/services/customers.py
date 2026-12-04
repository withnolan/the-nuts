"""Obtener o crear el Customer de Stripe de un usuario (sin duplicados)."""

import stripe
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import CurrentUser
from app.models import BillingCustomer
from app.stripe_client import stripe_error_to_http


def get_customer_id(db: Session, user_id: str) -> str | None:
    row = db.scalar(select(BillingCustomer).where(BillingCustomer.user_id == user_id))
    return row.stripe_customer_id if row else None


def get_or_create_customer_id(db: Session, client: stripe.StripeClient, user: CurrentUser) -> str:
    existing = get_customer_id(db, user.id)
    if existing:
        return existing

    params: stripe.params.CustomerCreateParams = {"metadata": {"user_id": user.id}}
    if user.email:
        params["email"] = user.email
    try:
        # La clave de idempotencia evita crear dos Customers si llegan dos
        # peticiones simultáneas del mismo usuario (válida 24 h en Stripe).
        customer = client.v1.customers.create(
            params, options={"idempotency_key": f"customer-create:{user.id}"}
        )
    except stripe.StripeError as exc:
        raise stripe_error_to_http(exc, "customers.create") from None

    db.add(BillingCustomer(user_id=user.id, stripe_customer_id=customer.id))
    try:
        db.commit()
    except IntegrityError:
        # Otra petición lo guardó a la vez: usamos el que quedó.
        db.rollback()
        existing = get_customer_id(db, user.id)
        if existing:
            return existing
        raise
    return customer.id
