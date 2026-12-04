from datetime import datetime, timezone

from app.models import BillingCustomer, Payment, StripeEvent, Subscription
from tests.conftest import make_event, post_event, sign, so

PERIOD_END = 1_900_000_000  # 2030


def _sub(status="active", cancel=False, user_id="user-1"):
    return {
        "id": "sub_1",
        "object": "subscription",
        "customer": "cus_123",
        "status": status,
        "cancel_at_period_end": cancel,
        "metadata": {"user_id": user_id},
        "items": {
            "object": "list",
            "data": [
                {
                    "id": "si_1",
                    "object": "subscription_item",
                    "price": {"id": "price_mensual", "object": "price"},
                    "current_period_end": PERIOD_END,
                }
            ],
        },
    }


# ------------------------------------------------------------------ firma


def test_rechaza_sin_firma(client):
    payload = make_event("payment_intent.succeeded", {"id": "pi_x"})
    r = client.post("/webhooks/stripe", content=payload)
    assert r.status_code == 400


def test_rechaza_firma_incorrecta(client):
    payload = make_event("payment_intent.succeeded", {"id": "pi_x"})
    r = post_event(client, payload, sign(payload, secret="whsec_otro"))
    assert r.status_code == 400


def test_rechaza_payload_manipulado(client):
    payload = make_event("payment_intent.succeeded", {"id": "pi_x"})
    sig = sign(payload)
    r = post_event(client, payload.replace(b"pi_x", b"pi_y"), sig)
    assert r.status_code == 400


def test_rechaza_firma_antigua_replay(client):
    payload = make_event("payment_intent.succeeded", {"id": "pi_x"})
    r = post_event(client, payload, sign(payload, timestamp=1_600_000_000))
    assert r.status_code == 400


def test_rechaza_evento_live_en_entorno_test(client):
    payload = make_event("payment_intent.succeeded", {"id": "pi_x"}, livemode=True)
    assert post_event(client, payload).status_code == 400


def test_ignora_tipos_no_gestionados(client):
    payload = make_event("product.created", {"id": "prod_1"})
    r = post_event(client, payload)
    assert r.status_code == 200 and r.json() == {"status": "ignored"}


# --------------------------------------------------------- idempotencia


def test_evento_duplicado_se_procesa_una_vez(client, fake_stripe, db_session_factory):
    fake_stripe.v1.subscriptions.retrieve.return_value = so(_sub())
    payload = make_event("customer.subscription.updated", _sub(), event_id="evt_dup")
    assert post_event(client, payload).json() == {"status": "processed"}
    assert post_event(client, payload).json() == {"status": "duplicate"}
    assert fake_stripe.v1.subscriptions.retrieve.call_count == 1
    with db_session_factory() as db:
        assert db.query(StripeEvent).count() == 1


def test_error_en_handler_permite_reintento(client, fake_stripe, db_session_factory):
    fake_stripe.v1.subscriptions.retrieve.side_effect = [RuntimeError("caída"), so(_sub())]
    payload = make_event("customer.subscription.updated", _sub(), event_id="evt_retry")
    try:
        r = post_event(client, payload)
        assert r.status_code == 500
    except RuntimeError:
        pass  # TestClient relanza excepciones del servidor
    with db_session_factory() as db:
        assert db.query(StripeEvent).count() == 0  # no queda marcado como procesado
    assert post_event(client, payload).json() == {"status": "processed"}


# --------------------------------------------------------- suscripciones


def test_suscripcion_sincroniza_estado_actual(client, fake_stripe, db_session_factory):
    # El evento trae "incomplete", pero en Stripe ya está "active": manda Stripe.
    fake_stripe.v1.subscriptions.retrieve.return_value = so(_sub(status="active"))
    payload = make_event("customer.subscription.created", _sub(status="incomplete"))
    assert post_event(client, payload).status_code == 200
    with db_session_factory() as db:
        sub = db.query(Subscription).one()
        assert (sub.user_id, sub.status, sub.price_id) == ("user-1", "active", "price_mensual")
        assert sub.current_period_end.replace(tzinfo=timezone.utc) == datetime.fromtimestamp(
            PERIOD_END, tz=timezone.utc
        )

    r = client.get("/suscripciones/estado", headers={"X-Demo-User-Id": "user-1"})
    assert r.json()["has_access"] is True


def test_suscripcion_cancelada_quita_acceso(client, fake_stripe):
    fake_stripe.v1.subscriptions.retrieve.return_value = so(_sub(status="canceled"))
    post_event(client, make_event("customer.subscription.deleted", _sub(status="canceled")))
    r = client.get("/suscripciones/estado", headers={"X-Demo-User-Id": "user-1"})
    assert r.json()["has_access"] is False
    assert r.json()["status"] == "canceled"


def test_invoice_paid_resincroniza_por_parent(client, fake_stripe, db_session_factory):
    fake_stripe.v1.subscriptions.retrieve.return_value = so(_sub())
    invoice = {
        "id": "in_1",
        "object": "invoice",
        "customer": "cus_123",
        "parent": {
            "type": "subscription_details",
            "subscription_details": {"subscription": "sub_1", "metadata": {}},
        },
    }
    assert post_event(client, make_event("invoice.paid", invoice)).status_code == 200
    fake_stripe.v1.subscriptions.retrieve.assert_called_with("sub_1")
    with db_session_factory() as db:
        assert db.query(Subscription).count() == 1


def test_suscripcion_de_cliente_desconocido_se_ignora(client, fake_stripe, db_session_factory):
    sub = _sub()
    sub["metadata"] = {}
    sub["customer"] = "cus_desconocido"
    fake_stripe.v1.subscriptions.retrieve.return_value = so(sub)
    assert post_event(client, make_event("customer.subscription.updated", sub)).status_code == 200
    with db_session_factory() as db:
        assert db.query(Subscription).count() == 0


def test_suscripcion_resuelve_usuario_por_customer(client, fake_stripe, db_session_factory):
    with db_session_factory() as db:
        db.add(BillingCustomer(user_id="user-9", stripe_customer_id="cus_123"))
        db.commit()
    sub = _sub()
    sub["metadata"] = {}
    fake_stripe.v1.subscriptions.retrieve.return_value = so(sub)
    post_event(client, make_event("customer.subscription.updated", sub))
    with db_session_factory() as db:
        assert db.query(Subscription).one().user_id == "user-9"


# --------------------------------------------------------------- Checkout


def _seed_checkout_payment(db_session_factory):
    with db_session_factory() as db:
        db.add(
            Payment(
                user_id="user-1",
                stripe_checkout_session_id="cs_1",
                price_id="price_unico",
                quantity=1,
                amount=1500,
                currency="eur",
                status="pending",
            )
        )
        db.commit()


def _session(payment_status="paid"):
    return {
        "id": "cs_1",
        "object": "checkout.session",
        "mode": "payment",
        "client_reference_id": "user-1",
        "payment_intent": "pi_9",
        "amount_total": 1500,
        "currency": "eur",
        "payment_status": payment_status,
        "metadata": {"user_id": "user-1"},
    }


def test_checkout_completado_marca_pagado(client, db_session_factory):
    _seed_checkout_payment(db_session_factory)
    post_event(client, make_event("checkout.session.completed", _session()))
    with db_session_factory() as db:
        p = db.query(Payment).one()
        assert (p.status, p.stripe_payment_intent_id) == ("succeeded", "pi_9")


def test_checkout_pago_asincrono(client, db_session_factory):
    _seed_checkout_payment(db_session_factory)
    post_event(client, make_event("checkout.session.completed", _session("unpaid"), event_id="evt_a"))
    with db_session_factory() as db:
        assert db.query(Payment).one().status == "processing"
    post_event(
        client, make_event("checkout.session.async_payment_failed", _session("unpaid"), event_id="evt_b")
    )
    with db_session_factory() as db:
        assert db.query(Payment).one().status == "failed"


def test_checkout_suscripcion_sincroniza(client, fake_stripe, db_session_factory):
    fake_stripe.v1.subscriptions.retrieve.return_value = so(_sub())
    session = {
        "id": "cs_2",
        "object": "checkout.session",
        "mode": "subscription",
        "client_reference_id": "user-1",
        "subscription": "sub_1",
        "metadata": {},
    }
    post_event(client, make_event("checkout.session.completed", session))
    with db_session_factory() as db:
        assert db.query(Subscription).one().status == "active"


# ------------------------------------------------- PaymentIntents y reembolsos


def _seed_pi_payment(db_session_factory, status="pending"):
    with db_session_factory() as db:
        db.add(
            Payment(
                user_id="user-1",
                stripe_payment_intent_id="pi_1",
                price_id="price_unico",
                quantity=1,
                amount=1500,
                currency="eur",
                status=status,
            )
        )
        db.commit()


def test_payment_intent_fuera_de_orden(client, fake_stripe, db_session_factory):
    """Llega primero 'succeeded' y después un 'payment_failed' antiguo: manda el estado real."""
    _seed_pi_payment(db_session_factory)
    fake_stripe.v1.payment_intents.retrieve.return_value = so(
        {"id": "pi_1", "object": "payment_intent", "status": "succeeded", "amount_received": 1500}
    )
    post_event(client, make_event("payment_intent.succeeded", {"id": "pi_1"}, event_id="evt_1"))
    post_event(client, make_event("payment_intent.payment_failed", {"id": "pi_1"}, event_id="evt_2"))
    with db_session_factory() as db:
        assert db.query(Payment).one().status == "succeeded"


def test_payment_intent_desconocido_no_falla(client, fake_stripe):
    # Lo que envía `stripe trigger payment_intent.succeeded`
    r = post_event(client, make_event("payment_intent.succeeded", {"id": "pi_ajeno"}))
    assert r.status_code == 200
    fake_stripe.v1.payment_intents.retrieve.assert_not_called()


def test_reembolso_total_y_parcial(client, fake_stripe, db_session_factory):
    _seed_pi_payment(db_session_factory, status="succeeded")
    charge = {"id": "ch_1", "object": "charge", "payment_intent": "pi_1", "amount": 1500}
    fake_stripe.v1.charges.retrieve.return_value = so({**charge, "amount_refunded": 500})
    post_event(client, make_event("charge.refunded", charge, event_id="evt_r1"))
    with db_session_factory() as db:
        assert db.query(Payment).one().status == "partially_refunded"
    fake_stripe.v1.charges.retrieve.return_value = so({**charge, "amount_refunded": 1500})
    post_event(client, make_event("charge.refunded", charge, event_id="evt_r2"))
    with db_session_factory() as db:
        assert db.query(Payment).one().status == "refunded"
    # Un succeeded tardío no "des-reembolsa"
    fake_stripe.v1.payment_intents.retrieve.return_value = so({"id": "pi_1", "status": "succeeded"})
    post_event(client, make_event("payment_intent.succeeded", {"id": "pi_1"}, event_id="evt_r3"))
    with db_session_factory() as db:
        assert db.query(Payment).one().status == "refunded"
