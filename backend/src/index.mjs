import { DynamoDBClient, TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, ScanCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import { SecretsManagerClient, GetSecretValueCommand } from '@aws-sdk/client-secrets-manager';
import { currentYearEnd, previousYearEnd, memberStatus } from './year.mjs';
import { verifyStripeSignature } from './signature.mjs';

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const sm = new SecretsManagerClient({});
const { MEMBERS_TABLE, PAYMENTS_TABLE, SECRET_ID, SITE_URL, MEMBERSHIP_NAME, CURRENCY, YEAR_END } = process.env;
const PRICE_CENTS = Number(process.env.PRICE_CENTS);

let secrets; // cached per Lambda container, but only once both keys are filled in
async function getSecrets() {
  if (secrets) return secrets;
  const r = await sm.send(new GetSecretValueCommand({ SecretId: SECRET_ID }));
  const s = JSON.parse(r.SecretString);
  if (s.stripeSecretKey && s.webhookSecret) secrets = s;
  return s;
}

const json = (statusCode, body) => ({
  statusCode,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

const scanAll = async (TableName) => {
  const items = [];
  let ExclusiveStartKey;
  do {
    const r = await db.send(new ScanCommand({ TableName, ExclusiveStartKey }));
    items.push(...r.Items);
    ExclusiveStartKey = r.LastEvaluatedKey;
  } while (ExclusiveStartKey);
  return items;
};

// ---------- public ----------

function publicSettings() {
  return json(200, {
    membershipName: MEMBERSHIP_NAME,
    priceCents: PRICE_CENTS,
    currency: CURRENCY,
    validUntil: currentYearEnd(new Date(), YEAR_END).toISOString(),
  });
}

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

async function checkoutMembership(event) {
  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch {
    return json(400, { error: 'invalid_json' });
  }
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!name || name.length > 100) return json(400, { error: 'invalid_name' });
  if (!EMAIL.test(email)) return json(400, { error: 'invalid_email' });

  const existing = await db.send(new GetCommand({ TableName: MEMBERS_TABLE, Key: { email } }));
  if (existing.Item && memberStatus(existing.Item.validUntil, new Date(), YEAR_END) === 'active') {
    return json(409, { error: 'already_member', validUntil: existing.Item.validUntil });
  }

  const { stripeSecretKey } = await getSecrets();
  // The amount comes from our config, never from the browser.
  const form = new URLSearchParams({
    mode: 'payment',
    customer_email: email,
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': CURRENCY,
    'line_items[0][price_data][unit_amount]': String(PRICE_CENTS),
    'line_items[0][price_data][product_data][name]': `${MEMBERSHIP_NAME} SEA`,
    success_url: `${SITE_URL}/?pago=ok`,
    cancel_url: `${SITE_URL}/?pago=cancelado`,
    'metadata[type]': 'MEMBERSHIP',
    'metadata[email]': email,
    'metadata[name]': name,
  });
  const r = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: { authorization: `Bearer ${stripeSecretKey}`, 'content-type': 'application/x-www-form-urlencoded' },
    body: form,
  });
  const session = await r.json();
  if (!r.ok || !session.url) {
    console.error('Stripe checkout error', r.status, session.error?.type, session.error?.code);
    return json(502, { error: 'stripe_error' });
  }
  return json(200, { url: session.url });
}

// ---------- Stripe webhook ----------

async function stripeWebhook(event) {
  const raw = event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('utf8') : event.body || '';
  const { webhookSecret } = await getSecrets();
  if (!verifyStripeSignature(raw, event.headers?.['stripe-signature'], webhookSecret)) {
    return json(400, { error: 'invalid_signature' });
  }
  const evt = JSON.parse(raw);
  // async_payment_succeeded covers slower payment methods that confirm after the session completes.
  if (!['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(evt.type)) {
    return json(200, { ignored: evt.type });
  }

  const s = evt.data.object;
  // Only paid sessions count; an unpaid one is recorded later by async_payment_succeeded.
  if (s.payment_status !== 'paid' || s.metadata?.type !== 'MEMBERSHIP') return json(200, { ignored: 'not_paid_membership' });

  const email = (s.metadata.email || '').toLowerCase();
  const paidAt = new Date(evt.created * 1000);
  const validUntil = currentYearEnd(paidAt, YEAR_END).toISOString();
  try {
    // One transaction: a repeated delivery fails the condition and changes nothing.
    await db.send(new TransactWriteCommand({
      TransactItems: [
        {
          Put: {
            TableName: PAYMENTS_TABLE,
            Item: { paymentId: s.id, type: 'MEMBERSHIP', email, amountCents: s.amount_total, currency: s.currency, createdAt: paidAt.toISOString() },
            ConditionExpression: 'attribute_not_exists(paymentId)',
          },
        },
        {
          Update: {
            TableName: MEMBERS_TABLE,
            Key: { email },
            UpdateExpression: 'SET #n = :n, paidAt = :p, validUntil = :v, joinedAt = if_not_exists(joinedAt, :p) ADD totalSpentCents :a',
            ExpressionAttributeNames: { '#n': 'name' },
            ExpressionAttributeValues: { ':n': s.metadata.name || email, ':p': paidAt.toISOString(), ':v': validUntil, ':a': s.amount_total },
          },
        },
      ],
    }));
  } catch (e) {
    if (e instanceof TransactionCanceledException && e.CancellationReasons?.[0]?.Code === 'ConditionalCheckFailed') {
      return json(200, { duplicate: true });
    }
    throw e; // 500: Stripe retries later
  }
  return json(200, { recorded: s.id });
}

// ---------- admin (behind Cognito) ----------

async function adminMembers() {
  const now = new Date();
  const members = (await scanAll(MEMBERS_TABLE)).map((m) => ({
    name: m.name,
    email: m.email,
    status: memberStatus(m.validUntil, now, YEAR_END),
    joinedAt: m.joinedAt,
    paidAt: m.paidAt,
    validUntil: m.validUntil,
    totalSpentCents: m.totalSpentCents || 0,
  }));
  members.sort((a, b) => (b.paidAt || '').localeCompare(a.paidAt || ''));
  return json(200, members);
}

async function adminStats() {
  const now = new Date();
  const yearEnd = currentYearEnd(now, YEAR_END);
  const yearStart = previousYearEnd(now, YEAR_END).toISOString();
  const [members, payments] = await Promise.all([scanAll(MEMBERS_TABLE), scanAll(PAYMENTS_TABLE)]);
  const count = (st) => members.filter((m) => memberStatus(m.validUntil, now, YEAR_END) === st).length;
  return json(200, {
    activeMembers: count('active'),
    notRenewed: count('not_renewed'),
    expired: count('expired'),
    revenueThisYearCents: payments.filter((p) => p.createdAt > yearStart).reduce((t, p) => t + (p.amountCents || 0), 0),
    currency: CURRENCY,
    yearEnd: yearEnd.toISOString(),
    daysUntilYearEnd: Math.ceil((yearEnd - now) / 86400000),
  });
}

// ---------- router ----------

const routes = {
  'GET /public/settings': publicSettings,
  'POST /checkout/membership': checkoutMembership,
  'POST /stripe/webhook': stripeWebhook,
  'GET /admin/stats': adminStats,
  'GET /admin/members': adminMembers,
};

export async function handler(event) {
  const route = routes[event.routeKey];
  if (!route) return json(404, { error: 'not_found' });
  try {
    return await route(event);
  } catch (e) {
    console.error(event.routeKey, e);
    return json(500, { error: 'internal_error' });
  }
}
