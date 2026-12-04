import * as demo from './demo.js';

const API = import.meta.env.VITE_API_URL;
const DEMO = import.meta.env.VITE_DEMO === 'true'; // GitHub Pages build: fake backend in the browser

async function readJson(res) {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

export async function getSettings() {
  if (DEMO) return demo.getSettings();
  const res = await fetch(`${API}/public/settings`);
  if (!res.ok) throw new Error(`settings ${res.status}`);
  return res.json();
}

// Returns { url } on success, or { error, validUntil? } on a known failure.
export async function startCheckout(name, email) {
  if (DEMO) return demo.startCheckout(name, email);
  const res = await fetch(`${API}/checkout/membership`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name, email }),
  });
  const body = await readJson(res);
  if (res.ok && body.url) return { url: body.url };
  return { error: body.error || 'generic', validUntil: body.validUntil };
}

export async function getEvents() {
  if (DEMO) return demo.getEvents();
  const res = await fetch(`${API}/public/events`);
  if (!res.ok) throw new Error(`events ${res.status}`);
  return res.json();
}

// The server picks the price: member price if the email is an active member.
export async function startEventCheckout(eventId, name, email) {
  if (DEMO) return demo.startEventCheckout(eventId, name, email);
  const res = await fetch(`${API}/checkout/event`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ eventId, name, email }),
  });
  const body = await readJson(res);
  if (res.ok && body.url) return { url: body.url };
  return { error: body.error || 'generic' };
}
