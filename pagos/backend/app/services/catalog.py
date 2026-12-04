"""Catálogo: qué se puede comprar y a qué precio.

Regla de oro: el importe SIEMPRE lo decide el servidor. El cliente solo
envía un ID de precio de la lista blanca y una cantidad acotada; el importe
y la moneda se leen del Price de Stripe.
"""

import time
from dataclasses import dataclass
from threading import Lock

import stripe
from fastapi import HTTPException

from app.config import Settings
from app.stripe_client import stripe_error_to_http

_CACHE_TTL_SECONDS = 300
_cache: dict[str, tuple[float, "CatalogPrice"]] = {}
_lock = Lock()


@dataclass(frozen=True)
class CatalogPrice:
    id: str
    unit_amount: int
    currency: str
    recurring: bool
    product_id: str


def clear_cache() -> None:
    with _lock:
        _cache.clear()


def get_price(client: stripe.StripeClient, settings: Settings, price_id: str) -> CatalogPrice:
    if price_id not in settings.stripe_allowed_price_ids:
        raise HTTPException(status_code=400, detail="Producto no disponible")

    now = time.monotonic()
    with _lock:
        hit = _cache.get(price_id)
        if hit and now - hit[0] < _CACHE_TTL_SECONDS:
            return hit[1]

    try:
        price = client.v1.prices.retrieve(price_id).to_dict()
    except stripe.StripeError as exc:
        raise stripe_error_to_http(exc, "prices.retrieve") from None

    if not price.get("active") or price.get("unit_amount") is None:
        # Precios inactivos o de importe variable/escalonado no se venden aquí.
        raise HTTPException(status_code=400, detail="Producto no disponible")

    product = price.get("product")
    product_id = product if isinstance(product, str) else product.get("id")
    result = CatalogPrice(
        id=price["id"],
        unit_amount=int(price["unit_amount"]),
        currency=str(price["currency"]),
        recurring=price.get("recurring") is not None,
        product_id=product_id,
    )
    with _lock:
        _cache[price_id] = (now, result)
    return result
