import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { verifyStripeSignature } from '../src/signature.mjs';

const secret = 'whsec_test';
const body = '{"id":"evt_1"}';
const sign = (t, b = body) => `t=${t},v1=${crypto.createHmac('sha256', secret).update(`${t}.${b}`).digest('hex')}`;

test('valid signature passes', () => {
  assert.equal(verifyStripeSignature(body, sign(1000), secret, 1000), true);
});

test('tampered body, wrong secret, old timestamp and missing header fail', () => {
  assert.equal(verifyStripeSignature('{"id":"evt_2"}', sign(1000), secret, 1000), false);
  assert.equal(verifyStripeSignature(body, sign(1000), 'whsec_other', 1000), false);
  assert.equal(verifyStripeSignature(body, sign(1000), secret, 1000 + 301), false);
  assert.equal(verifyStripeSignature(body, undefined, secret, 1000), false);
});
