import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EVENTS, openEvent, upcomingEvents, ticketPrice } from '../src/events.mjs';

test('members pay less, and it is never free (Stripe needs an amount)', () => {
  for (const e of EVENTS) {
    assert.equal(ticketPrice(e, true), e.memberPriceCents);
    assert.equal(ticketPrice(e, false), e.priceCents);
    assert.ok(e.memberPriceCents > 0 && e.memberPriceCents < e.priceCents);
  }
});

test('past or unknown events are closed', () => {
  const now = new Date('2026-12-04T18:00:00Z');
  assert.equal(openEvent('networking-navidad', now).id, 'networking-navidad');
  assert.equal(openEvent('networking-navidad', new Date('2026-12-18T00:00:00Z')), undefined);
  assert.equal(openEvent('nope', now), undefined);
  assert.equal(upcomingEvents(new Date('2027-01-01T00:00:00Z')).length, 2);
});
