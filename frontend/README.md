# frontend/ (owner: Leo)

The React site: the public "Hazte socio" page and the admin dashboard. **Spanish and English, with a language switch.** Everything AWS is Nolan's (`backend/`).

## Status

Built: public page, admin login + dashboard, Spanish/English switch. Tested in a browser against the live API (public settings) and with sample data (dashboard).

**Run it locally** (Node 20+):

```bash
cd frontend && npm install && npm run dev
```

Open <http://localhost:5173> (public page) and <http://localhost:5173/admin> (dashboard). The admin page is downloaded only when opened, so the public page stays small.

**Build for Amplify Hosting:**

```bash
cd frontend && npm run build
```

Publish `frontend/dist`. For `/admin` to work after a page reload, add this rewrite in Amplify (*Hosting › Rewrites and redirects*): source `/admin`, target `/index.html`, type `200 (Rewrite)`. Without it, `/#/admin` still works.

Files: `src/i18n.js` (all texts, ES + EN), `src/PublicPage.jsx`, `src/MemberCard.jsx` (the live member card), `src/AdminPage.jsx` (login, dashboard, 5-second refresh, new-member toast), `src/motion.js` (card tilt, number count-up), `src/api.js` (public API calls), `src/styles.css`.

Design: warm paper background, ink black and one orange accent; Instrument Serif for headlines, Geist for text, Geist Mono for small labels (all bundled, no external font requests). Motion only where it means something: page entrance, the card that follows the pointer and gets a "Paid" stamp after paying, counters that tick up and rows that flash when someone pays. Everything respects "reduce motion" in the OS settings, and the card tilt is off on touch screens.

## 45-minute scope

1. **Public page `/`:** membership name and price, a form (name + email), and the button "Hazte socio" / "Become a member".
2. **Admin page `/admin`:** login + dashboard (KPI cards, countdown banner, members table).
3. **Language switch ES / EN:** keep all text in one object per language. If time is short, drop English first.

Cut for now (README "next steps"): events and tickets, settings screen, CSV export.

## Setup

Vite + React:

```bash
npm create vite@latest . -- --template react
```

```bash
npm install aws-amplify @aws-amplify/ui-react
```

Config values are already in `frontend/.env` (real, live values; none of them are secret):

```
VITE_API_URL=https://XXXX.execute-api.eu-north-1.amazonaws.com
VITE_USER_POOL_ID=eu-north-1_XXXX
VITE_USER_POOL_CLIENT_ID=XXXX
```

**Never put the Stripe secret key (`sk_test_...`) in the frontend or the repo.** The frontend never talks to Stripe directly.

## API (the contract with the backend)

All responses are JSON. Amounts are in **cents** (`3000` = €30,00).

### `GET /public/settings` (no login)

```json
{ "membershipName": "Socio", "priceCents": 3000, "currency": "eur", "validUntil": "2027-08-31T23:59:59.000Z" }
```

### `POST /checkout/membership` (no login)

Body: `{ "name": "Ana García", "email": "ana@example.com" }`

- `200` → `{ "url": "https://checkout.stripe.com/..." }` → do `window.location.href = url`
- `409` → `{ "error": "already_member", "validUntil": "..." }` → show "Ya eres socio hasta el 31/08/2027"
- `400` → `{ "error": "invalid_name" | "invalid_email" }`

After paying, Stripe sends the user back to the site root:

- `/?pago=ok` → show "¡Pago recibido! Ya eres socio." (the dashboard updates a few seconds later)
- `/?pago=cancelado` → show "Pago cancelado."

Test card: `4242 4242 4242 4242`, any future date, any CVC.

### Admin endpoints (login required)

Send the Cognito token: header `Authorization: Bearer <idToken>`.

```js
import { fetchAuthSession } from 'aws-amplify/auth';
const token = (await fetchAuthSession()).tokens.idToken.toString();
const res = await fetch(`${import.meta.env.VITE_API_URL}/admin/stats`, { headers: { Authorization: `Bearer ${token}` } });
```

`GET /admin/stats`:

```json
{
  "activeMembers": 12, "notRenewed": 5, "expired": 3,
  "revenueThisYearCents": 36000, "currency": "eur",
  "yearEnd": "2027-08-31T23:59:59.000Z", "daysUntilYearEnd": 270
}
```

`GET /admin/members` (newest payment first):

```json
[
  { "name": "Ana García", "email": "ana@example.com", "status": "active",
    "joinedAt": "...", "paidAt": "...", "validUntil": "2027-08-31T23:59:59.000Z", "totalSpentCents": 3000 }
]
```

`status` is `active`, `not_renewed` (member last year, hasn't paid this year) or `expired`.

Refresh the dashboard every 5 seconds so new members appear live during the demo.

## Login (admin only)

```jsx
import { Amplify } from 'aws-amplify';
import { Authenticator } from '@aws-amplify/ui-react';
import '@aws-amplify/ui-react/styles.css';

Amplify.configure({
  Auth: { Cognito: {
    userPoolId: import.meta.env.VITE_USER_POOL_ID,
    userPoolClientId: import.meta.env.VITE_USER_POOL_CLIENT_ID,
  } },
});

// Wrap only the admin page; hide sign-up (accounts are created by Nolan).
<Authenticator hideSignUp>{({ signOut }) => <Dashboard onSignOut={signOut} />}</Authenticator>
```

## Deploying

Run `npm run build` and tell Nolan; he publishes `frontend/dist` to Amplify Hosting. Because it's a single-page app, use query params (`/?pago=ok`) or one `/admin` route.
