import pytest
from pydantic import ValidationError

from app.config import Settings

BASE = dict(
    database_url="sqlite://",
    stripe_secret_key="sk_test_x",
    stripe_publishable_key="pk_test_x",
    stripe_webhook_secret="whsec_x",
    stripe_allowed_price_ids="price_a",
    auth_mode="demo",
    app_env="development",
)


def make(**over):
    return Settings(_env_file=None, **{**BASE, **over})


def test_config_valida():
    s = make()
    assert s.stripe_allowed_price_ids == ["price_a"]
    assert not s.is_live


def test_secreto_no_aparece_en_repr():
    assert "sk_test_x" not in repr(make())


@pytest.mark.parametrize(
    "over",
    [
        {"stripe_secret_key": "pk_test_x"},  # clave equivocada
        {"stripe_webhook_secret": "abc"},
        {"stripe_allowed_price_ids": ""},
        {"stripe_allowed_price_ids": "prod_123"},
        {"stripe_secret_key": "sk_live_x", "stripe_publishable_key": "pk_live_x"},  # live fuera de prod
        {"stripe_publishable_key": "pk_live_x"},  # modos mezclados
        {"auth_mode": "jwt"},  # jwt sin clave
        {"app_return_url": "javascript:alert(1)"},
    ],
)
def test_config_insegura_no_arranca(over):
    with pytest.raises(ValidationError):
        make(**over)


def test_produccion_exige_live_https_y_sin_demo():
    live = dict(stripe_secret_key="rk_live_x", stripe_publishable_key="pk_live_x", app_env="production")
    with pytest.raises(ValidationError):
        make(**live)  # auth demo
    with pytest.raises(ValidationError):
        make(**live, auth_mode="jwt", auth_jwt_key="k", app_return_url="http://x")
    with pytest.raises(ValidationError):
        make(
            app_env="production", auth_mode="jwt", auth_jwt_key="k", app_return_url="https://x"
        )  # claves test
    ok = make(
        **live, auth_mode="jwt", auth_jwt_key="k", auth_jwt_algorithm="HS256", app_return_url="https://x"
    )
    assert ok.is_live
