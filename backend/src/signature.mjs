import crypto from 'node:crypto';

// Stripe-Signature: t=<timestamp>,v1=<hex hmac of "t.body">. Rejects signatures older than 5 minutes.
export function verifyStripeSignature(rawBody, header, secret, nowSec = Math.floor(Date.now() / 1000)) {
  if (!header || !secret) return false;
  const items = header.split(',');
  const t = Number(items.find((p) => p.startsWith('t='))?.slice(2));
  const sigs = items.filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
  if (!t || !sigs.length || Math.abs(nowSec - t) > 300) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${t}.${rawBody}`).digest('hex');
  return sigs.some((s) => s.length === expected.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected)));
}
