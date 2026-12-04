"""Configuración de tests: SQLite en memoria y un cliente de Stripe falso.

Ningún test llama a Stripe de verdad. La verificación de firma de webhooks
sí usa el código real del SDK.
"""

import hashlib
import hmac
import json
import os
import time
from typing import Any
from unittest.mock import MagicMock

os.environ.update(
    {
        "APP_ENV": "test",
        "DATABASE_URL": "sqlite+pysqlite:///:memory:",
        "STRIPE_SECRET_KEY": "sk_test_dummy",
        "STRIPE_PUBLISHABLE_KEY": "pk_test_dummy",
        "STRIPE_WEBHOOK_SECRET": "whsec_test_secret",
        "STRIPE_ALLOWED_PRICE_IDS": "price_unico,price_mensual",
        "APP_RETURN_URL": "https://web.ejemplo.test/pagos",
        "AUTH_MODE": "demo",
    }
)

import pytest  # noqa: E402
import stripe  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app import models  # noqa: E402,F401
from app.db import Base, get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.services import catalog  # noqa: E402
from app.stripe_client import get_stripe  # noqa: E402

WEBHOOK_SECRET = "whsec_test_secret"


def so(data: dict[str, Any]) -> stripe.StripeObject:
    return stripe.StripeObject.construct_from(data, "sk_test_dummy")


PRICES = {
    "price_unico": {
        "id": "price_unico",
        "object": "price",
        "active": True,
        "unit_amount": 1500,
        "currency": "eur",
        "recurring": None,
        "product": "prod_1",
    },
    "price_mensual": {
        "id": "price_mensual",
        "object": "price",
        "active": True,
        "unit_amount": 999,
        "currency": "eur",
        "recurring": {"interval": "month"},
        "product": "prod_2",
    },
}


class FakeStripe:
    """Imita lo que usa la plantilla de stripe.StripeClient."""

    def __init__(self) -> None:
        self._real = stripe.StripeClient("sk_test_dummy")
        self.v1 = MagicMock()
        self.v1.prices.retrieve.side_effect = lambda pid, *a, **k: so(PRICES[pid])
        self.v1.customers.create.return_value = so({"id": "cus_123", "object": "customer"})
        self.v1.checkout.sessions.create.return_value = so(
            {
                "id": "cs_test_1",
                "object": "checkout.session",
                "url": "https://checkout.stripe.com/c/pay/cs_test_1",
            }
        )
        self.v1.payment_intents.create.return_value = so(
            {
                "id": "pi_1",
                "object": "payment_intent",
                "status": "requires_payment_method",
                "client_secret": "pi_1_secret_abc",
            }
        )
        self.v1.billing_portal.sessions.create.return_value = so(
            {
                "id": "bps_1",
                "object": "billing_portal.session",
                "url": "https://billing.stripe.com/p/session/x",
            }
        )

    def construct_event(self, payload: Any, sig: str, secret: str) -> stripe.Event:
        return self._real.construct_event(payload, sig, secret)


@pytest.fixture()
def fake_stripe() -> FakeStripe:
    return FakeStripe()


@pytest.fixture()
def db_session_factory():
    # Por defecto SQLite en memoria. Para probar contra PostgreSQL real:
    #   TEST_DATABASE_URL=postgresql+psycopg://usuario@localhost/pagos_test pytest
    # (¡usa una base de datos desechable: se borran las tablas!)
    url = os.environ.get("TEST_DATABASE_URL")
    if url:
        engine = create_engine(url)
        Base.metadata.drop_all(engine)
    else:
        engine = create_engine(
            "sqlite+pysqlite:///:memory:", connect_args={"check_same_thread": False}, poolclass=StaticPool
        )
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, expire_on_commit=False)
    yield factory
    if url:
        Base.metadata.drop_all(engine)
    engine.dispose()


@pytest.fixture()
def client(fake_stripe: FakeStripe, db_session_factory) -> TestClient:
    catalog.clear_cache()

    def _db():
        s = db_session_factory()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_db] = _db
    app.dependency_overrides[get_stripe] = lambda: fake_stripe
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def sign(payload: bytes, secret: str = WEBHOOK_SECRET, timestamp: int | None = None) -> str:
    ts = timestamp or int(time.time())
    mac = hmac.new(secret.encode(), f"{ts}.".encode() + payload, hashlib.sha256).hexdigest()
    return f"t={ts},v1={mac}"


def make_event(
    event_type: str, obj: dict[str, Any], event_id: str = "evt_1", livemode: bool = False
) -> bytes:
    return json.dumps(
        {
            "id": event_id,
            "object": "event",
            "type": event_type,
            "livemode": livemode,
            "created": int(time.time()),
            "api_version": "2026-11-18.endive",
            "data": {"object": obj},
        }
    ).encode()


def post_event(client: TestClient, payload: bytes, signature: str | None = None):
    headers = {"Content-Type": "application/json"}
    headers["Stripe-Signature"] = signature if signature is not None else sign(payload)
    return client.post("/webhooks/stripe", content=payload, headers=headers)
