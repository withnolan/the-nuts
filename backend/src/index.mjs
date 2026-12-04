import { DynamoDBClient, TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, ScanCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import { SecretsManagerClient, GetSecretValueCommand } from '@aws-sdk/client-secrets-manager';
import { currentYearEnd, previousYearEnd, memberStatus } from './year.mjs';
import { verifyStripeSignature } from './signature.mjs';
import { openEvent, upcomingEvents, ticketPrice, EVENTS } from './events.mjs';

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

// Parses and validates { name, email, ... } from the browser. Returns { error } or the clean values.
function readBuyer(event) {
  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch {
    return { error: json(400, { error: 'invalid_json' }) };
  }
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!name || name.length > 100) return { error: json(400, { error: 'invalid_name' }) };
  if (!EMAIL.test(email)) return { error: json(400, { error: 'invalid_email' }) };
  return { body, name, email };
}

async function getMember(email) {
  const r = await db.send(new GetCommand({ TableName: MEMBERS_TABLE, Key: { email } }));
  return r.Item;
}
const isActive = (member) => !!member && memberStatus(member.validUntil, new Date(), YEAR_END) === 'active';

// The amount always comes from our config, never from the browser.
async function stripeCheckout({ email, amountCents, product, successQuery, metadata }) {
  const { stripeSecretKey } = await getSecrets();
  const form = new URLSearchParams({
    mode: 'payment',
    customer_email: email,
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': CURRENCY,
    'line_items[0][price_data][unit_amount]': String(amountCents),
    'line_items[0][price_data][product_data][name]': product,
    success_url: `${SITE_URL}/?${successQuery}`,
    cancel_url: `${SITE_URL}/?pago=cancelado`,
  });
  for (const [k, v] of Object.entries(metadata)) form.append(`metadata[${k}]`, v);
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

async function checkoutMembership(event) {
  const b = readBuyer(event);
  if (b.error) return b.error;
  const existing = await getMember(b.email);
  if (isActive(existing)) return json(409, { error: 'already_member', validUntil: existing.validUntil });
  return stripeCheckout({
    email: b.email,
    amountCents: PRICE_CENTS,
    product: `${MEMBERSHIP_NAME} SEA`,
    successQuery: 'pago=ok',
    metadata: { type: 'MEMBERSHIP', email: b.email, name: b.name },
  });
}

function publicEvents() {
  return json(200, upcomingEvents().map((e) => ({ ...e, currency: CURRENCY })));
}

async function checkoutEvent(event) {
  const b = readBuyer(event);
  if (b.error) return b.error;
  const ev = openEvent(b.body.eventId);
  if (!ev) return json(400, { error: 'invalid_event' });
  const member = isActive(await getMember(b.email));
  return stripeCheckout({
    email: b.email,
    amountCents: ticketPrice(ev, member),
    product: `${ev.title.es}${member ? ' (precio socio)' : ''}`,
    successQuery: `pago=ok&evento=${ev.id}`,
    metadata: { type: 'EVENT', email: b.email, name: b.name, eventId: ev.id },
  });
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
  const type = s.metadata?.type;
  if (s.payment_status !== 'paid' || !['MEMBERSHIP', 'EVENT'].includes(type)) return json(200, { ignored: 'not_paid_or_unknown' });

  const email = (s.metadata.email || '').toLowerCase();
  const name = s.metadata.name || email;
  const paidAt = new Date(evt.created * 1000);
  const validUntil = currentYearEnd(paidAt, YEAR_END).toISOString();
  const payment = { paymentId: s.id, type, email, name, amountCents: s.amount_total, currency: s.currency, createdAt: paidAt.toISOString() };
  if (type === 'EVENT') payment.eventId = s.metadata.eventId;
  // The payment Put is always first: a repeated delivery fails its condition and the whole transaction changes nothing.
  const items = [{ Put: { TableName: PAYMENTS_TABLE, Item: payment, ConditionExpression: 'attribute_not_exists(paymentId)' } }];
  if (type === 'MEMBERSHIP') {
    items.push(
      {
        Update: {
          TableName: MEMBERS_TABLE,
          Key: { email },
          UpdateExpression: 'SET #n = :n, paidAt = :p, validUntil = :v, joinedAt = if_not_exists(joinedAt, :p) ADD totalSpentCents :a',
          ExpressionAttributeNames: { '#n': 'name' },
          ExpressionAttributeValues: { ':n': name, ':p': paidAt.toISOString(), ':v': validUntil, ':a': s.amount_total },
        },
      },
    );
  }
  try {
    await db.send(new TransactWriteCommand({ TransactItems: items }));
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
    revenueThisYearCents: payments.filter((p) => p.type === 'MEMBERSHIP' && p.createdAt > yearStart).reduce((t, p) => t + (p.amountCents || 0), 0),
    currency: CURRENCY,
    yearEnd: yearEnd.toISOString(),
    daysUntilYearEnd: Math.ceil((yearEnd - now) / 86400000),
  });
}

async function adminEvents() {
  const tickets = (await scanAll(PAYMENTS_TABLE)).filter((p) => p.type === 'EVENT');
  return json(200, EVENTS.map((e) => {
    const sold = tickets.filter((t) => t.eventId === e.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return {
      ...e,
      currency: CURRENCY,
      ticketsSold: sold.length,
      revenueCents: sold.reduce((t, p) => t + (p.amountCents || 0), 0),
      attendees: sold.map((p) => ({ name: p.name, email: p.email, paidAt: p.createdAt, amountCents: p.amountCents })),
    };
  }));
}

// ---------- router ----------

const routes = {
  'GET /public/settings': publicSettings,
  'POST /checkout/membership': checkoutMembership,
  'GET /public/events': publicEvents,
  'POST /checkout/event': checkoutEvent,
  'POST /stripe/webhook': stripeWebhook,
  'GET /admin/stats': adminStats,
  'GET /admin/members': adminMembers,
  'GET /admin/events': adminEvents,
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
