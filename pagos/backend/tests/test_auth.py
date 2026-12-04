import time

import jwt
import pytest
from fastapi import HTTPException

from app.auth import get_current_user
from app.config import Settings

KEY = "clave-de-pruebas-hs256-suficientemente-larga-123456"


def settings(**over):
    base = dict(
        database_url="sqlite://",
        stripe_secret_key="sk_test_x",
        stripe_publishable_key="pk_test_x",
        stripe_webhook_secret="whsec_x",
        stripe_allowed_price_ids="price_a",
        auth_mode="jwt",
        auth_jwt_algorithm="HS256",
        auth_jwt_key=KEY,
        auth_jwt_audience="mi-api",
        auth_jwt_issuer="https://auth.ejemplo.test",
    )
    return Settings(_env_file=None, **{**base, **over})


def token(**claims):
    base = {
        "sub": "user-42",
        "aud": "mi-api",
        "iss": "https://auth.ejemplo.test",
        "exp": int(time.time()) + 60,
    }
    return jwt.encode({**base, **claims}, KEY, algorithm="HS256")


def call(s, auth=None, demo=None):
    return get_current_user(settings=s, authorization=auth, x_demo_user_id=demo)


def test_jwt_valido():
    user = call(settings(), f"Bearer {token(email='a@b.c')}")
    assert user.id == "user-42" and user.email == "a@b.c"


@pytest.mark.parametrize(
    "auth",
    [
        None,
        "Basic abc",
        "Bearer basura",
        f"Bearer {token(exp=int(time.time()) - 3600)}",  # caducado
        f"Bearer {token(aud='otra-api')}",  # otra audiencia
        f"Bearer {token(iss='https://malo.test')}",  # otro emisor
        "Bearer "
        + jwt.encode(
            {"sub": "x", "exp": int(time.time()) + 60},
            "otra-clave-distinta-de-la-buena-123456",
            algorithm="HS256",
        ),
        "Bearer "
        + jwt.encode(
            {"sub": "x", "aud": "mi-api", "iss": "https://auth.ejemplo.test", "exp": int(time.time()) + 60},
            None,
            algorithm="none",
        ),
    ],
)
def test_jwt_invalido(auth):
    with pytest.raises(HTTPException) as exc:
        call(settings(), auth)
    assert exc.value.status_code == 401


def test_modo_jwt_ignora_cabecera_demo():
    with pytest.raises(HTTPException):
        call(settings(), None, demo="user-1")


def test_modo_demo_valida_formato():
    s = settings(auth_mode="demo")
    assert call(s, demo="user-1").id == "user-1"
    with pytest.raises(HTTPException):
        call(s, demo="x" * 200)
    with pytest.raises(HTTPException):
        call(s, demo="<script>")
