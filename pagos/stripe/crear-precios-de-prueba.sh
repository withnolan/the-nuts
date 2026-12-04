#!/usr/bin/env bash
# Crea en MODO TEST un precio único y uno mensual con la Stripe CLI.
# Requisitos: Stripe CLI instalada y "stripe login" hecho.
# Copia los dos IDs price_... que imprime en STRIPE_ALLOWED_PRICE_IDS del .env.
set -euo pipefail

echo "Precio único (15,00 EUR):"
stripe prices create \
  --unit-amount=1500 --currency=eur \
  -d "product_data[name]=Producto de prueba" | grep -m1 '"id": "price_'

echo "Precio mensual (9,99 EUR/mes):"
stripe prices create \
  --unit-amount=999 --currency=eur \
  -d "recurring[interval]=month" \
  -d "product_data[name]=Suscripción de prueba" | grep -m1 '"id": "price_'
