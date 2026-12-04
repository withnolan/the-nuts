#!/usr/bin/env bash
# Reenvía a tu backend local los eventos de Stripe (modo test/sandbox).
# Imprime un secreto whsec_... : cópialo en STRIPE_WEBHOOK_SECRET del .env
# (no cambia entre reinicios) y reinicia el backend.
set -euo pipefail
PUERTO="${1:-8000}"
stripe listen --latest \
  --events checkout.session.completed,checkout.session.async_payment_succeeded,checkout.session.async_payment_failed,checkout.session.expired,payment_intent.succeeded,payment_intent.processing,payment_intent.payment_failed,payment_intent.canceled,customer.subscription.created,customer.subscription.updated,customer.subscription.deleted,customer.subscription.paused,customer.subscription.resumed,invoice.paid,invoice.payment_failed,charge.refunded,charge.dispute.created,customer.deleted \
  --forward-to "localhost:${PUERTO}/webhooks/stripe"
