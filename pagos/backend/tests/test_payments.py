
from app.models import BillingCustomer, Payment, Subscription

USER = {"X-Demo-User-Id": "user-1"}


def test_requiere_autenticacion(client):
    r = client.post("/pagos/checkout", json={"price_id": "price_unico"})
    assert r.status_code == 401


def test_config_publica_sin_secretos(client):
    r = client.get("/pagos/config")
    assert r.status_code == 200
    body = r.text
    assert "pk_test_dummy" in body
    assert "sk_test" not in body and "whsec" not in body


def test_checkout_pago_unico(client, fake_stripe, db_session_factory):
    r = client.post("/pagos/checkout", json={"price_id": "price_unico", "quantity": 2}, headers=USER)
    assert r.status_code == 200, r.text
    assert r.json()["url"].startswith("https://checkout.stripe.com/")

    params = fake_stripe.v1.checkout.sessions.create.call_args.args[0]
    assert params["mode"] == "payment"
    assert params["ui_mode"] == "hosted_page"
    assert params["customer"] == "cus_123"
    assert params["line_items"] == [{"price": "price_unico", "quantity": 2}]
    assert "payment_method_types" not in params
    assert params["success_url"] == "https://web.ejemplo.test/pagos/exito"
    assert params["cancel_url"] == "https://web.ejemplo.test/pagos/cancelado"

    with db_session_factory() as db:
        p = db.query(Payment).one()
        assert (p.user_id, p.amount, p.status) == ("user-1", 3000, "pending")
        assert db.query(BillingCustomer).one().stripe_customer_id == "cus_123"


def test_checkout_suscripcion(client, fake_stripe):
    r = client.post("/pagos/checkout", json={"price_id": "price_mensual"}, headers=USER)
    assert r.status_code == 200
    params = fake_stripe.v1.checkout.sessions.create.call_args.args[0]
    assert params["mode"] == "subscription"
    assert params["subscription_data"]["metadata"]["user_id"] == "user-1"


def test_no_permite_segunda_suscripcion(client, db_session_factory):
    with db_session_factory() as db:
        db.add(
            Subscription(
                user_id="user-1",
                stripe_subscription_id="sub_1",
                stripe_customer_id="cus_123",
                status="active",
                cancel_at_period_end=False,
            )
        )
        db.commit()
    r = client.post("/pagos/checkout", json={"price_id": "price_mensual"}, headers=USER)
    assert r.status_code == 409


def test_precio_fuera_de_lista_blanca(client, fake_stripe):
    r = client.post("/pagos/checkout", json={"price_id": "price_otro"}, headers=USER)
    assert r.status_code == 400
    fake_stripe.v1.prices.retrieve.assert_not_called()


def test_no_acepta_importes_del_cliente(client):
    r = client.post("/pagos/checkout", json={"price_id": "price_unico", "amount": 1}, headers=USER)
    assert r.status_code == 422


def test_cantidad_acotada(client):
    r = client.post("/pagos/checkout", json={"price_id": "price_unico", "quantity": 11}, headers=USER)
    assert r.status_code == 400
    r = client.post("/pagos/checkout", json={"price_id": "price_unico", "quantity": 0}, headers=USER)
    assert r.status_code == 422


def test_portal_sin_cliente_404(client):
    assert client.post("/pagos/portal", headers=USER).status_code == 404


def test_portal(client, fake_stripe, db_session_factory):
    with db_session_factory() as db:
        db.add(BillingCustomer(user_id="user-1", stripe_customer_id="cus_123"))
        db.commit()
    r = client.post("/pagos/portal", headers=USER)
    assert r.status_code == 200
    params = fake_stripe.v1.billing_portal.sessions.create.call_args.args[0]
    assert params == {"customer": "cus_123", "return_url": "https://web.ejemplo.test/pagos/portal"}


def test_usuario_no_ve_pagos_ajenos(client, db_session_factory):
    with db_session_factory() as db:
        db.add(Payment(user_id="otro", status="succeeded", quantity=1, amount=100, currency="eur"))
        db.commit()
    r = client.get("/pagos/mis-pagos", headers=USER)
    assert r.json() == []
