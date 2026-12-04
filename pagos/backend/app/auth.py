"""Identificación del usuario que hace la petición.

ADAPTA ESTE ARCHIVO A TU SISTEMA DE USUARIOS. La plantilla trae dos modos:

- demo: solo para desarrollo local. El ID de usuario llega en la cabecera
  "X-Demo-User-Id". Cualquiera podría hacerse pasar por otro usuario, por
  eso la configuración impide arrancar en producción con este modo.
- jwt: valida un JWT firmado por tu proveedor de identidad (tu propio
  backend, Auth0, Cognito, Supabase, Firebase con clave pública, etc.).
"""

import re
from dataclasses import dataclass

import jwt
from fastapi import Depends, Header, HTTPException, status

from app.config import Settings, get_settings

_USER_ID_RE = re.compile(r"^[A-Za-z0-9_\-:.@|]{1,128}$")


@dataclass(frozen=True)
class CurrentUser:
    id: str
    email: str | None = None


def _unauthorized() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="No autenticado",
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_current_user(
    settings: Settings = Depends(get_settings),
    authorization: str | None = Header(default=None),
    x_demo_user_id: str | None = Header(default=None),
) -> CurrentUser:
    if settings.auth_mode == "demo":
        if settings.app_env == "production":  # defensa en profundidad
            raise HTTPException(status_code=500, detail="Configuración inválida")
        if not x_demo_user_id or not _USER_ID_RE.match(x_demo_user_id):
            raise _unauthorized()
        return CurrentUser(id=x_demo_user_id)

    if not authorization or not authorization.lower().startswith("bearer "):
        raise _unauthorized()
    token = authorization[7:].strip()
    key = settings.auth_jwt_key.replace("\\n", "\n")
    try:
        claims = jwt.decode(
            token,
            key,
            algorithms=[settings.auth_jwt_algorithm],  # nunca aceptar "none" ni mezclar algoritmos
            audience=settings.auth_jwt_audience or None,
            issuer=settings.auth_jwt_issuer or None,
            options={"require": ["exp", "sub"], "verify_aud": bool(settings.auth_jwt_audience)},
            leeway=30,
        )
    except jwt.PyJWTError:
        raise _unauthorized() from None
    sub = str(claims.get("sub", ""))
    if not _USER_ID_RE.match(sub):
        raise _unauthorized()
    email = claims.get("email") if isinstance(claims.get("email"), str) else None
    return CurrentUser(id=sub, email=email)
