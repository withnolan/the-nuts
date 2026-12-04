# Plantilla genérica de pagos con Stripe (backend)

Base reutilizable para añadir pagos con Stripe a cualquier proyecto. Es solo backend: **FastAPI (Python)**, **SQLAlchemy 2 + Alembic** y **PostgreSQL**. Vale para cualquier frontend (web, app móvil, otro backend), porque solo expone una API HTTP.

Qué trae:

- **Pago único** con Stripe Checkout (página de pago alojada por Stripe).
- **Suscripciones** con Checkout. La plantilla impide crear dos suscripciones a la vez para el mismo usuario.
- **Portal de cliente** de Stripe, donde el usuario cambia de tarjeta, ve sus facturas y cancela o cambia de plan.
- **Webhooks** con verificación de firma, idempotencia a prueba de concurrencia y tolerancia a eventos desordenados.
- **Reembolsos y disputas**: el estado se actualiza solo, y las disputas dejan un aviso en el log.
- 52 tests automáticos que no llaman a Stripe.

Versiones probadas (diciembre de 2026): Python 3.11 o superior (probado con 3.13), `stripe` 17.1.0 (fija la **API 2026-11-18.endive**), FastAPI 0.165, SQLAlchemy 2.1, PostgreSQL 16.

---

## 1. Estructura

```
plantilla-pagos-stripe/
├── README.md                  ← este archivo
├── SEGURIDAD.md               ← decisiones de seguridad y checklist para producción
├── docker-compose.yml         ← PostgreSQL local para desarrollo
├── stripe/
│   ├── crear-precios-de-prueba.sh / .ps1   ← crea precios de test con la Stripe CLI
│   ├── escuchar-webhooks.sh / .ps1         ← reenvía webhooks a tu máquina
│   └── eventos-webhook.txt                 ← eventos que hay que suscribir
└── backend/
    ├── .env.example           ← variables de entorno (sin claves reales)
    ├── requirements.txt       ← dependencias fijadas
    ├── alembic/               ← migraciones de base de datos
    ├── app/
    │   ├── main.py            ← aplicación FastAPI
    │   ├── config.py          ← configuración validada (no arranca si es insegura)
    │   ├── auth.py            ← ⚠ CONECTA AQUÍ TU SISTEMA DE USUARIOS
    │   ├── models.py          ← tablas: clientes, pagos, suscripciones, eventos
    │   ├── stripe_client.py   ← cliente de Stripe y traducción de errores
    │   ├── routers/           ← endpoints (pagos, suscripciones, webhooks)
    │   └── services/          ← catálogo, clientes de Stripe, lógica de webhooks
    └── tests/
```

## 2. Endpoints

| Método | Ruta | Para qué | Autenticación |
|---|---|---|---|
| GET | `/pagos/config` | Clave publicable y precios disponibles | No |
| POST | `/pagos/checkout` | Crea una sesión de Checkout (pago único o suscripción, según el precio) y devuelve la `url` a la que redirigir | Sí |
| POST | `/pagos/portal` | Devuelve la `url` del portal de cliente | Sí |
| GET | `/pagos/mis-pagos` | Últimos 50 pagos del usuario | Sí |
| GET | `/suscripciones/estado` | `has_access`, estado, plan y fin del periodo | Sí |
| POST | `/webhooks/stripe` | Receptor de eventos de Stripe | Firma de Stripe |
| GET | `/salud` | Comprobación de vida | No |

En desarrollo, la documentación interactiva está en `http://localhost:8000/docs`. En producción se desactiva.

El cuerpo de las compras es siempre `{"price_id": "price_...", "quantity": 1}`. **El cliente nunca envía importes.** El servidor solo acepta precios de la lista blanca `STRIPE_ALLOWED_PRICE_IDS` y lee el importe del Price de Stripe.

## 3. Puesta en marcha en local

### 3.1 Requisitos

- [ ] Python 3.11 o superior
- [ ] Docker, o un PostgreSQL propio
- [ ] Una cuenta de Stripe. Trabaja siempre en **modo de prueba (sandbox)**.
- [ ] [Stripe CLI](https://docs.stripe.com/stripe-cli) instalada. Después ejecuta `stripe login`.

### 3.2 Base de datos

```bash
docker compose up -d          # PostgreSQL en 127.0.0.1:5432 (usuario/clave de ejemplo)
```

### 3.3 Backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
cp .env.example .env             # Windows: copy .env.example .env
```

### 3.4 Datos de Stripe en el `.env`

- [ ] **Claves**: copia la secreta y la publicable de *Panel de Stripe › Desarrolladores › Claves de API*, en modo test.
  - Lo recomendado es crear una **clave restringida** (`rk_test_…`) con escritura solo en: Customers, Checkout Sessions, PaymentIntents, Customer portal. Y con lectura en: Prices, Products, Subscriptions, Charges. Si una llamada falla por permisos, el log indica cuál falta.
- [ ] **Precios**: ejecuta `stripe/crear-precios-de-prueba.sh` (o `.ps1` en Windows) y copia los dos `price_…` en `STRIPE_ALLOWED_PRICE_IDS`.
- [ ] **Portal de cliente**: actívalo una vez en *Configuración › Billing › Portal de cliente* (modo test). Si no, `/pagos/portal` devuelve error.
- [ ] **Métodos de pago**: se activan en *Configuración › Pagos › Métodos de pago*. La plantilla no fija `payment_method_types`, porque ese parámetro ya no existe en las versiones recientes de la API.

### 3.5 Webhooks en local

En otra terminal:

```bash
./stripe/escuchar-webhooks.sh          # Windows: .\stripe\escuchar-webhooks.ps1
```

Imprime `Ready! Your webhook signing secret is whsec_…`. Copia ese valor en `STRIPE_WEBHOOK_SECRET`. El secreto no cambia entre reinicios.

### 3.6 Arrancar

```bash
cd backend
alembic upgrade head                  # crea las tablas
uvicorn app.main:app --reload --port 8000
```

## 4. Probar con la Stripe CLI

En desarrollo, el modo de autenticación es `demo`: el usuario se indica con la cabecera `X-Demo-User-Id`.

**Pago único con Checkout**

```bash
curl -s -X POST localhost:8000/pagos/checkout \
  -H "Content-Type: application/json" -H "X-Demo-User-Id: usuario-1" \
  -d '{"price_id":"price_TU_PRECIO_UNICO","quantity":1}'
```

Abre la `url` que devuelve y paga con la tarjeta `4242 4242 4242 4242`, con cualquier fecha futura y cualquier CVC. En la terminal de `stripe listen` verás llegar `checkout.session.completed`, y el backend responderá `200`. Comprueba el resultado:

```bash
curl -s localhost:8000/pagos/mis-pagos -H "X-Demo-User-Id: usuario-1"
```

**Suscripción**

Haz la misma petición con el precio mensual. Tras pagar:

```bash
curl -s localhost:8000/suscripciones/estado -H "X-Demo-User-Id: usuario-1"
# {"has_access": true, "status": "active", ...}
```

**Portal de cliente**

```bash
curl -s -X POST localhost:8000/pagos/portal -H "X-Demo-User-Id: usuario-1"
```

Abre la `url` y cancela la suscripción. Llegará `customer.subscription.updated` (con `cancel_at_period_end: true`), o `customer.subscription.deleted` si la cancelación es inmediata.

**Tarjetas de prueba útiles**

| Tarjeta | Resultado |
|---|---|
| `4242 4242 4242 4242` | Pago correcto |
| `4000 0025 0000 3155` | Pide autenticación 3D Secure |
| `4000 0000 0000 9995` | Rechazada por fondos insuficientes |
| `4000 0000 0000 0341` | Se guarda, pero falla al cobrar (útil para probar `invoice.payment_failed`) |

**Eventos sueltos**

```bash
stripe trigger payment_intent.succeeded
stripe trigger customer.subscription.created
stripe trigger charge.refunded
```

Estos eventos sintéticos no pertenecen a ningún usuario de tu base de datos. El backend los registra y los ignora sin error. Sirven para comprobar la firma y la idempotencia. Para probar el flujo completo, usa los `curl` de arriba.

**Reembolso**: haz un reembolso desde el panel (*Pagos › … › Reembolsar*). El pago pasará a `refunded` o `partially_refunded`.

## 5. Tests automáticos

```bash
cd backend
pytest                                   # 52 tests, SQLite en memoria, sin red
# Contra PostgreSQL real (BD desechable: borra las tablas):
TEST_DATABASE_URL=postgresql+psycopg://pagos:cambia-esta-clave@localhost:5432/pagos_test pytest
ruff check app tests                     # lint, incluidas reglas de seguridad (bandit)
```

Los tests cubren:

- Firma no válida, manipulada o antigua (replay).
- Evento live en un entorno de test.
- Duplicados y reintento tras un error.
- Eventos fuera de orden.
- Reembolsos parciales y totales.
- Lista blanca de precios, importes enviados por el cliente y cantidades fuera de rango.
- Claves de idempotencia.
- Aislamiento entre usuarios.
- JWT caducado, con otra audiencia o emisor, firmado con otra clave o con `alg=none`.
- Configuraciones inseguras que no deben arrancar.

## 6. Adaptarlo a tu proyecto

- [ ] **Autenticación** (`app/auth.py`): pon `AUTH_MODE=jwt` y configura `AUTH_JWT_*` con la clave de tu proveedor de identidad. El claim `sub` es el ID de usuario. Si tu sistema no usa JWT, sustituye `get_current_user`.
- [ ] **URLs de retorno**: pon en `APP_RETURN_URL` la base de las páginas de tu frontend (`/exito`, `/cancelado`, `/portal`). Esas páginas solo informan. **El pago se confirma por webhook**, nunca por llegar a `/exito`.
- [ ] **Política de acceso** (`app/routers/subscriptions.py`, `ACCESS_STATUSES`): decide si `past_due` da un periodo de gracia.
- [ ] **Qué ocurre al pagar** (`app/services/webhook_handlers.py`): hay un punto de enganche por evento para enviar emails, conceder créditos, avisar de disputas, etc.
- [ ] **Precios**: añade o quita IDs en `STRIPE_ALLOWED_PRICE_IDS`. Si el catálogo crece, cámbialo por una tabla propia.
- [ ] **App móvil**: Stripe solo redirige a URLs `https`. Para volver a una app nativa, usa enlaces universales (iOS) o App Links (Android) en `APP_RETURN_URL`. Ojo: las tiendas de apps tienen normas propias sobre cobrar contenido digital fuera de su sistema de pago.

## 7. Paso a producción

- [ ] `APP_ENV=production`. La app no arranca sin claves live, sin `AUTH_MODE=jwt` o sin `APP_RETURN_URL` en https.
- [ ] Claves live **restringidas** (`rk_live_…`) en un gestor de secretos, no en un archivo `.env`.
- [ ] Endpoint de webhook en *Desarrolladores › Webhooks*:
  - URL `https://TU-API/webhooks/stripe`.
  - Solo los eventos de `stripe/eventos-webhook.txt`.
  - **Versión de API 2026-11-18.endive**.
  - Copia su `whsec_…` (distinto del de la CLI).
- [ ] La versión de la API de la cuenta y la del SDK deben coincidir. Si actualizas `stripe` a otra versión mayor, revisa el [changelog](https://docs.stripe.com/changelog) y actualiza también el endpoint de webhook.
- [ ] Portal de cliente, métodos de pago, emails de recibo y Radar configurados en modo live.
- [ ] HTTPS obligatorio delante de la API (proxy o balanceador), con límite de peticiones (rate limiting) en `/pagos/*`.
- [ ] Logs y alertas: errores 5xx en `/webhooks/stripe` (Stripe reintenta hasta 3 días) y avisos de `DISPUTA`.
- [ ] Revisa [SEGURIDAD.md](SEGURIDAD.md).

## 8. Referencias (documentación pública de Stripe)

- Checkout: https://docs.stripe.com/payments/checkout
- Suscripciones: https://docs.stripe.com/billing/subscriptions/build-subscriptions
- Portal de cliente: https://docs.stripe.com/customer-management
- Webhooks y firma: https://docs.stripe.com/webhooks
- Idempotencia: https://docs.stripe.com/api/idempotent_requests
- Stripe CLI `listen`: https://docs.stripe.com/cli/listen
- Tarjetas de prueba: https://docs.stripe.com/testing
- Changelog de la API: https://docs.stripe.com/changelog
