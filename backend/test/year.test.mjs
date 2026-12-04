import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currentYearEnd, memberStatus } from '../src/year.mjs';

test('year end is the next 31 August', () => {
  assert.equal(currentYearEnd(new Date('2026-12-04T18:00:00Z')).toISOString(), '2027-08-31T23:59:59.000Z');
  assert.equal(currentYearEnd(new Date('2027-08-31T10:00:00Z')).toISOString(), '2027-08-31T23:59:59.000Z');
  assert.equal(currentYearEnd(new Date('2027-09-01T00:00:00Z')).toISOString(), '2028-08-31T23:59:59.000Z');
});

test('member status', () => {
  const now = new Date('2026-12-04T18:00:00Z');
  assert.equal(memberStatus('2027-08-31T23:59:59.000Z', now), 'active');
  assert.equal(memberStatus('2026-08-31T23:59:59.000Z', now), 'not_renewed');
  assert.equal(memberStatus('2025-08-31T23:59:59.000Z', now), 'expired');
});
