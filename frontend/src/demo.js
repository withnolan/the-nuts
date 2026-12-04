// Demo mode (GitHub Pages): a fake backend that lives in the browser's localStorage.
// It reuses the real backend rules (academic year, member status, member price),
// so the demo behaves like the AWS version, minus Stripe and the database.
import { currentYearEnd, previousYearEnd, memberStatus } from '../../backend/src/year.mjs';
import { EVENTS, ticketPrice } from '../../backend/src/events.mjs';

const KEY = 'sea-demo-v1';
const YEAR_END = '08-31';
const PRICE_CENTS = 3000;
const DAY = 86400000;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const home = () => window.location.origin + import.meta.env.BASE_URL;

// The real events have fixed dates; here they move with today so the demo never runs out of events.
const OFFSET_DAYS = [13, 48, 69];
const demoEvents = () =>
  EVENTS.map((e, i) => {
    const d = new Date(Date.now() + OFFSET_DAYS[i] * DAY);
    d.setUTCHours(new Date(e.date).getUTCHours(), new Date(e.date).getUTCMinutes(), 0, 0);
    return { ...e, date: d.toISOString(), currency: 'eur' };
  });

const NAMES = ['Ana García', 'Pablo Martín', 'Lucía Fernández', 'Diego López', 'Marta Sánchez', 'Javier Romero', 'Carmen Ruiz',
  'Álvaro Navarro', 'Elena Torres', 'Sergio Díaz', 'Laura Moreno', 'Hugo Jiménez', 'Sara Álvarez', 'Daniel Molina',
  'Paula Ortega', 'Adrián Castro', 'Irene Delgado', 'Marcos Ramos', 'Nerea Gil', 'Iván Serrano'];
const emailOf = (n) => n.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/ /g, '.') + '@example.com';

// 12 active members, 5 from last year who haven't renewed, 3 expired, and 15 tickets.
function seed() {
  const now = new Date();
  const end = currentYearEnd(now, YEAR_END);
  const prev = previousYearEnd(now, YEAR_END);
  const prev2 = new Date(prev); prev2.setUTCFullYear(prev.getUTCFullYear() - 1);
  const sinceStart = Math.max(1, Math.floor((now - prev) / DAY));
  const at = (base, k, span) => new Date(base.getTime() + (1 + ((k * 37) % span)) * DAY + 12 * 3600000).toISOString();
  const members = {};
  const payments = [];
  const pay = (p) => payments.push({ paymentId: `demo_${payments.length}`, currency: 'eur', ...p });
  NAMES.forEach((name, i) => {
    const email = emailOf(name);
    let paidAt, validUntil;
    if (i < 12) { paidAt = at(prev, i, sinceStart); validUntil = end.toISOString(); }
    else if (i < 17) { paidAt = at(prev2, i, 90); validUntil = prev.toISOString(); }
    else { const p3 = new Date(prev2); p3.setUTCFullYear(p3.getUTCFullYear() - 1); paidAt = at(p3, i, 90); validUntil = prev2.toISOString(); }
    members[email] = { name, email, paidAt, joinedAt: paidAt, validUntil, totalSpentCents: PRICE_CENTS };
    pay({ type: 'MEMBERSHIP', email, name, amountCents: PRICE_CENTS, createdAt: paidAt });
  });
  const events = demoEvents();
  [[0, [0, 1, 3, 4, 6, 8, 10, 12, 14]], [1, [2, 5, 9, 15]], [2, [1, 7]]].forEach(([ev, who]) =>
    who.forEach((i) => {
      const email = emailOf(NAMES[i]);
      const active = memberStatus(members[email].validUntil, now, YEAR_END) === 'active';
      pay({ type: 'EVENT', eventId: events[ev].id, email, name: NAMES[i], amountCents: ticketPrice(events[ev], active),
        createdAt: new Date(now.getTime() - (2 + ((i * 13) % 20)) * DAY).toISOString() });
    }),
  );
  return { members, payments };
}

const load = () => JSON.parse(localStorage.getItem(KEY) || 'null') || save(seed());
function save(db) { localStorage.setItem(KEY, JSON.stringify(db)); return db; }
export const resetDemo = () => localStorage.removeItem(KEY);

const isActive = (m) => !!m && memberStatus(m.validUntil, new Date(), YEAR_END) === 'active';

function readBuyer(name, email) {
  name = (name || '').trim();
  email = (email || '').trim().toLowerCase();
  if (!name || name.length > 100) return { error: 'invalid_name' };
  if (!EMAIL.test(email)) return { error: 'invalid_email' };
  return { name, email };
}

// ---- public API (same shapes as the real api.js) ----

export async function getSettings() {
  return { membershipName: 'Socio', priceCents: PRICE_CENTS, currency: 'eur', validUntil: currentYearEnd(new Date(), YEAR_END).toISOString() };
}

// Instead of Stripe, the payment is recorded at once (what the webhook did) and we go straight to the success page.
export async function startCheckout(rawName, rawEmail) {
  const b = readBuyer(rawName, rawEmail);
  if (b.error) return b;
  const db = load();
  const m = db.members[b.email];
  if (isActive(m)) return { error: 'already_member', validUntil: m.validUntil };
  const now = new Date().toISOString();
  db.members[b.email] = { ...m, name: b.name, email: b.email, paidAt: now, joinedAt: m?.joinedAt || now,
    validUntil: currentYearEnd(new Date(), YEAR_END).toISOString(), totalSpentCents: (m?.totalSpentCents || 0) + PRICE_CENTS };
  db.payments.push({ paymentId: `demo_${Date.now()}`, type: 'MEMBERSHIP', email: b.email, name: b.name, amountCents: PRICE_CENTS, currency: 'eur', createdAt: now });
  save(db);
  return { url: `${home()}?pago=ok` };
}

export async function getEvents() {
  return demoEvents();
}

export async function startEventCheckout(eventId, rawName, rawEmail) {
  const b = readBuyer(rawName, rawEmail);
  if (b.error) return b;
  const ev = demoEvents().find((e) => e.id === eventId);
  if (!ev) return { error: 'invalid_event' };
  const db = load();
  db.payments.push({ paymentId: `demo_${Date.now()}`, type: 'EVENT', eventId, email: b.email, name: b.name,
    amountCents: ticketPrice(ev, isActive(db.members[b.email])), currency: 'eur', createdAt: new Date().toISOString() });
  save(db);
  return { url: `${home()}?pago=ok&evento=${eventId}` };
}

// ---- admin API: same calculations as backend/src/index.mjs ----

export async function demoAdminGet(path) {
  const { members, payments } = load();
  const now = new Date();
  const list = Object.values(members);
  if (path === '/admin/members') {
    return list
      .map((m) => ({ ...m, status: memberStatus(m.validUntil, now, YEAR_END), totalSpentCents: m.totalSpentCents || 0 }))
      .sort((a, b) => (b.paidAt || '').localeCompare(a.paidAt || ''));
  }
  if (path === '/admin/stats') {
    const yearEnd = currentYearEnd(now, YEAR_END);
    const yearStart = previousYearEnd(now, YEAR_END).toISOString();
    const count = (st) => list.filter((m) => memberStatus(m.validUntil, now, YEAR_END) === st).length;
    return {
      activeMembers: count('active'), notRenewed: count('not_renewed'), expired: count('expired'),
      revenueThisYearCents: payments.filter((p) => p.type === 'MEMBERSHIP' && p.createdAt > yearStart).reduce((t, p) => t + p.amountCents, 0),
      currency: 'eur', yearEnd: yearEnd.toISOString(), daysUntilYearEnd: Math.ceil((yearEnd - now) / DAY),
    };
  }
  if (path === '/admin/events') {
    const tickets = payments.filter((p) => p.type === 'EVENT');
    return demoEvents().map((e) => {
      const sold = tickets.filter((t) => t.eventId === e.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return { ...e, ticketsSold: sold.length, revenueCents: sold.reduce((t, p) => t + p.amountCents, 0),
        attendees: sold.map((p) => ({ name: p.name, email: p.email, paidAt: p.createdAt, amountCents: p.amountCents })) };
    });
  }
  throw Object.assign(new Error(`${path} 404`), { status: 404 });
}
