import logging

import stripe
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.config import Settings, get_settings
from app.db import get_db
from app.services.webhook_handlers import process_event
from app.stripe_client import get_stripe

logger = logging.getLogger("pagos.webhooks")
router = APIRouter(tags=["webhooks"])

MAX_WEBHOOK_BYTES = 1_000_000


@router.post("/webhooks/stripe", include_in_schema=False)
async def stripe_webhook(
    request: Request,
    settings: Settings = Depends(get_settings),
    client: stripe.StripeClient = Depends(get_stripe),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    """Receptor de webhooks de Stripe.

    Sin autenticación de usuario: la autenticidad la da la firma
    `Stripe-Signature`, que se verifica sobre el cuerpo CRUDO (sin parsear)
    con el secreto whsec_. La firma incluye una marca de tiempo y se rechaza
    si tiene más de 5 minutos (protección contra repetición).
    """
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > MAX_WEBHOOK_BYTES:
        raise HTTPException(status_code=413, detail="Payload demasiado grande")
    payload = await request.body()
    if len(payload) > MAX_WEBHOOK_BYTES:
        raise HTTPException(status_code=413, detail="Payload demasiado grande")

    signature = request.headers.get("stripe-signature")
    if not signature:
        raise HTTPException(status_code=400, detail="Falta la firma")
    try:
        event = client.construct_event(payload, signature, settings.stripe_webhook_secret)
    except stripe.SignatureVerificationError:
        logger.warning("Webhook con firma no válida rechazado")
        raise HTTPException(status_code=400, detail="Firma no válida") from None
    except ValueError:
        raise HTTPException(status_code=400, detail="Payload no válido") from None

    if bool(event.livemode) != settings.is_live:
        logger.warning("Evento %s con livemode=%s no coincide con el entorno", event.id, event.livemode)
        raise HTTPException(status_code=400, detail="Modo no coincide")

    result = await run_in_threadpool(process_event, db, client, event)
    return {"status": result}
