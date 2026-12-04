const API = import.meta.env.VITE_API_URL;

async function readJson(res) {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

export async function getSettings() {
  const res = await fetch(`${API}/public/settings`);
  if (!res.ok) throw new Error(`settings ${res.status}`);
  return res.json();
}

// Returns { url } on success, or { error, validUntil? } on a known failure.
export async function startCheckout(name, email) {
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
  const res = await fetch(`${API}/public/events`);
  if (!res.ok) throw new Error(`events ${res.status}`);
  return res.json();
}

// The server picks the price: member price if the email is an active member.
export async function startEventCheckout(eventId, name, email) {
  const res = await fetch(`${API}/checkout/event`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ eventId, name, email }),
  });
  const body = await readJson(res);
  if (res.ok && body.url) return { url: body.url };
  return { error: body.error || 'generic' };
}
