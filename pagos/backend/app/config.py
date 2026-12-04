"""Configuración centralizada y validada al arrancar.

Si falta algo o hay una combinación peligrosa (claves live en desarrollo,
modo de autenticación demo en producción...), la aplicación NO arranca.
"""

from functools import lru_cache
from typing import Annotated, Literal

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


def _split_csv(value: object) -> list[str]:
    if isinstance(value, str):
        return [v.strip() for v in value.split(",") if v.strip()]
    if isinstance(value, (list, tuple)):
        return [str(v).strip() for v in value if str(v).strip()]
    return []


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_env: Literal["development", "test", "production"] = "development"
    database_url: str

    stripe_secret_key: str = Field(repr=False)
    stripe_publishable_key: str
    stripe_webhook_secret: str = Field(repr=False)
    stripe_allowed_price_ids: Annotated[list[str], NoDecode] = Field(default_factory=list)
    merchant_display_name: str = "Mi Empresa"

    # Base de las URLs a las que Stripe devuelve al usuario tras Checkout o el
    # portal: {app_return_url}/exito, /cancelado y /portal.
    app_return_url: str = "http://localhost:3000/pagos"
    cors_allowed_origins: Annotated[list[str], NoDecode] = Field(default_factory=list)

    auth_mode: Literal["demo", "jwt"] = "demo"
    auth_jwt_algorithm: str = "RS256"
    auth_jwt_key: str = Field(default="", repr=False)
    auth_jwt_audience: str = ""
    auth_jwt_issuer: str = ""

    # Límite de cantidad por compra (evita abusos y errores de tecleo).
    max_quantity: int = 10

    @field_validator("stripe_allowed_price_ids", "cors_allowed_origins", mode="before")
    @classmethod
    def _csv(cls, v: object) -> list[str]:
        return _split_csv(v)

    @field_validator("app_return_url")
    @classmethod
    def _strip_slash(cls, v: str) -> str:
        if not v.startswith(("https://", "http://")):
            raise ValueError("APP_RETURN_URL debe ser una URL http(s).")
        return v.rstrip("/")

    @property
    def is_live(self) -> bool:
        return self.stripe_secret_key.startswith(("sk_live_", "rk_live_"))

    @model_validator(mode="after")
    def _validate_security(self) -> "Settings":
        sk, pk, wh = self.stripe_secret_key, self.stripe_publishable_key, self.stripe_webhook_secret

        if not sk.startswith(("sk_test_", "sk_live_", "rk_test_", "rk_live_")):
            raise ValueError("STRIPE_SECRET_KEY debe empezar por sk_ o rk_ (test o live).")
        if not pk.startswith(("pk_test_", "pk_live_")):
            raise ValueError("STRIPE_PUBLISHABLE_KEY debe empezar por pk_test_ o pk_live_.")
        if not wh.startswith("whsec_"):
            raise ValueError("STRIPE_WEBHOOK_SECRET debe empezar por whsec_.")
        if self.is_live != pk.startswith("pk_live_"):
            raise ValueError("La clave secreta y la publicable deben ser del mismo modo (test o live).")
        if not self.stripe_allowed_price_ids:
            raise ValueError("STRIPE_ALLOWED_PRICE_IDS no puede estar vacío.")
        for pid in self.stripe_allowed_price_ids:
            if not pid.startswith("price_"):
                raise ValueError(f"ID de precio no válido en STRIPE_ALLOWED_PRICE_IDS: {pid!r}")
        if not 1 <= self.max_quantity <= 1000:
            raise ValueError("max_quantity fuera de rango.")

        if self.app_env == "production":
            if not self.is_live:
                raise ValueError("En producción se requieren claves live de Stripe.")
            if self.auth_mode == "demo":
                raise ValueError("AUTH_MODE=demo está prohibido en producción.")
            if not self.app_return_url.startswith("https://"):
                raise ValueError("APP_RETURN_URL debe ser https en producción.")
            if "*" in self.cors_allowed_origins:
                raise ValueError("CORS con '*' está prohibido en producción.")
        elif self.is_live:
            raise ValueError("Claves live de Stripe solo se permiten con APP_ENV=production.")

        if self.auth_mode == "jwt":
            if not self.auth_jwt_key:
                raise ValueError("AUTH_MODE=jwt requiere AUTH_JWT_KEY.")
            if self.auth_jwt_algorithm not in {
                "HS256",
                "HS384",
                "HS512",
                "RS256",
                "RS384",
                "RS512",
                "ES256",
                "ES384",
                "PS256",
            }:
                raise ValueError("AUTH_JWT_ALGORITHM no soportado.")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]
