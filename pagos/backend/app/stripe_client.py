"""Cliente de Stripe y utilidades comunes."""

import logging
from functools import lru_cache

import stripe
from fastapi import HTTPException

from app.config import get_settings

logger = logging.getLogger("pagos.stripe")


@lru_cache
def get_stripe() -> stripe.StripeClient:
    settings = get_settings()
    # El SDK fija la versión de la API (stripe 17.1.0 -> 2026-11-18.endive).
    # Usa la MISMA versión en el endpoint de webhook del panel de Stripe.
    return stripe.StripeClient(
        settings.stripe_secret_key,
        max_network_retries=2,  # reintentos seguros: el SDK añade claves de idempotencia
    )


def stripe_error_to_http(exc: stripe.StripeError, context: str) -> HTTPException:
    """Traduce un error de Stripe a una respuesta HTTP sin filtrar detalles internos."""
    # Se registra el código y el request id (útil para soporte de Stripe),
    # nunca la clave ni datos de tarjeta (que además nunca pasan por aquí).
    logger.warning(
        "Error de Stripe en %s: tipo=%s código=%s request_id=%s mensaje=%s",
        context,
        type(exc).__name__,
        getattr(exc, "code", None),
        getattr(exc, "request_id", None),
        (getattr(exc, "user_message", None) or str(exc))[:300],
    )
    if isinstance(exc, stripe.IdempotencyError):
        return HTTPException(status_code=409, detail="Petición duplicada con parámetros distintos")
    if isinstance(exc, stripe.CardError):
        return HTTPException(status_code=402, detail="El pago ha sido rechazado")
    if isinstance(exc, stripe.RateLimitError):
        return HTTPException(status_code=503, detail="Servicio de pagos ocupado, inténtalo de nuevo")
    return HTTPException(status_code=502, detail="No se pudo completar la operación de pago")
