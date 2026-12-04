# Seguridad de la plantilla de pagos

Este documento resume qué protege la plantilla y qué queda de tu parte.

## Lo que ya está resuelto

**Datos de tarjeta**
- Ningún dato de tarjeta pasa por el backend. Se introducen en Stripe (Checkout, portal, Payment Element o SDK nativo), así que tu alcance PCI se reduce al mínimo (SAQ A).
- La base de datos solo guarda IDs de Stripe, importes, estados y el ID de tu usuario. No guarda datos personales ni de pago.

**Importes**
- El cliente nunca envía importes. Solo manda `price_id` y `quantity`.
- `price_id` debe estar en la lista blanca `STRIPE_ALLOWED_PRICE_IDS`. El importe y la moneda se leen del Price en Stripe.
- `quantity` está acotada a 1–10 (configurable).
- Los campos que no se esperan se rechazan (`extra="forbid"`).

**Webhooks**
- La firma `Stripe-Signature` se verifica sobre el cuerpo crudo.
- Se rechazan las firmas con más de 5 minutos, para evitar repeticiones (replay).
- Se rechazan los eventos live en entornos de test, y al revés.
- Los payloads de más de 1 MB se rechazan.

**Idempotencia de webhooks**
- Cada evento se registra en `stripe_events`, dentro de la misma transacción que sus efectos.
- Un evento duplicado o concurrente se procesa una sola vez. Está probado con 5 entregas simultáneas en PostgreSQL.
- Si el procesado falla, se deshace todo y Stripe reintenta.

**Orden de los eventos**
- Las suscripciones, los PaymentIntents y los cargos se vuelven a leer de Stripe, que es la fuente de verdad. Un evento antiguo que llega tarde no pisa el estado real.
- Un `succeeded` tardío no deshace un reembolso.

**Idempotencia de las llamadas a Stripe**
- `/pagos/checkout` acepta una `Idempotency-Key` (UUID) opcional, que se acota al usuario. Un doble clic o un reintento de red no generan dos sesiones de pago.
- La creación de Customers usa una clave propia por usuario, más una restricción única en la base de datos.

**Suscripciones duplicadas**
- Si el usuario ya tiene una suscripción viva, no se le deja crear otra.

**Configuración que falla al arrancar** si:
- Faltan claves, o tienen un formato que no corresponde.
- Se mezclan claves test y live.
- Hay claves live fuera de producción.
- Hay `AUTH_MODE=demo` en producción.
- `APP_RETURN_URL` no es https en producción.
- CORS tiene `*` en producción.
- `AUTH_MODE=jwt` no tiene clave.

**Autenticación JWT**
- Se fijan los algoritmos permitidos, así que no se acepta `alg=none`.
- Se exigen `exp` y `sub`, y se comprueban la audiencia y el emisor si están configurados.
- El ID de usuario se valida con una expresión regular.

**Secretos**
- Las claves no salen en `repr` ni en los logs.
- `.env` está en `.gitignore`.
- `/pagos/config` solo expone la clave publicable.

**Errores**
- El cliente recibe mensajes genéricos.
- En el log quedan el tipo, el código y el `request_id` de Stripe, para soporte.

**Cabeceras y CORS**
- Cabeceras: `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy` y HSTS en producción.
- CORS está cerrado por defecto.
- `/docs` y `/openapi.json` se desactivan en producción.

**Retorno tras el pago**
- Las URLs de retorno salen de la configuración, nunca de la petición, así que no hay redirección abierta.
- Llegar a `/exito` no concede nada: el pago se confirma solo por webhook.

## Lo que queda de tu parte

- [ ] **Autenticación real** (`app/auth.py`) conectada a tu proveedor de identidad.
- [ ] **HTTPS** obligatorio y **rate limiting** delante de la API (proxy, API gateway o WAF).
- [ ] **Claves restringidas** (`rk_live_…`) guardadas en un gestor de secretos, con rotación periódica. Si una clave se filtra, revócala en el panel.
- [ ] **Usuario de base de datos** con permisos mínimos, conexión TLS y copias de seguridad.
- [ ] **Alertas** de errores 5xx en `/webhooks/stripe`, de disputas (`DISPUTA` en el log) y de `invoice.payment_failed`.
- [ ] **Radar** (antifraude de Stripe) revisado, y 3D Secure según la normativa PSD2/SCA si operas en la UE.
- [ ] **Actualizaciones**: fija la versión del SDK y, al cambiar de versión mayor, revisa el changelog de la API y prueba con la Stripe CLI antes de desplegar.
- [ ] **Datos personales**: si guardas email u otros datos, aplica el RGPD (base legal, retención, derecho de supresión). La plantilla no los guarda.
