# Project plan: SEA fees and payments platform

Module 5 of the Hackathon AWS x SEA: **Panel de cuotas** (Fees dashboard), *tracking members' fees and payments*.

This document collects everything we have decided so far. Things SEA has not defined yet are listed under [Open questions](#open-questions) and are designed as **settings**, not hard-coded values.

## 1. The idea

SEA (Spanish Entrepreneurship Association) needs to collect money and know who has paid. As far as we know, there are two kinds of payment:

1. **Annual membership.** A person pays a yearly fee to become a member. We call them **"socio"** for now (the usual word in Spanish associations); the name is a setting, so SEA can change it to partner, miembro, etc.
2. **Event tickets.** Events can have an entry fee, with a **general price** and a cheaper **member price**.

Members get discounts on events (and possibly other things later). There is **one fee for the whole association**, not one per club.

Pitch: *"Pay once a year, save on every event, and SEA sees all its income at a glance."*

## 2. Decisions so far

| Topic | Decision | Why |
|---|---|---|
| Payments | **Stripe only**, in test mode for the hackathon. **Cards only**; no cash, no SEPA | Hosted payment page and receipts; no payment form to build. Card payments confirm instantly, so the webhook stays simple |
| Membership billing | **One-time yearly payment**, not an auto-renewing subscription | Simpler; students tend to dislike auto-renew |
| Membership validity | **Until the end of the academic year** (`academicYearEnd`, default 31 August) | Matches university life; everyone renews on the same date |
| Events | **A simple events list of our own**, typed in by the admin (name, date, prices) | Just enough to sell tickets; it is not a calendar (that is Module 4) |
| Roles system | **None.** Only one admin login; members never log in | Roles and permissions are Module 3, another team's job |
| Login | **Cognito**, only to protect the admin dashboard | The dashboard shows personal data (GDPR) and has buttons that create payments and change records |
| Unknown pricing | Prices and names configurable in a **Settings** record | SEA has not decided prices or names yet |
| Scope | We track the money; membership status comes from the payment | Keeps us in Module 5 instead of overlapping Modules 2 (applications) and 4 (calendar) |
| Other modules | **We don't build other modules.** If we need something from one, we make the simplest stand-in inside our own app | Example: our own events list instead of a calendar; members exist only because they paid, not a member directory |

### What Cognito is (and why we keep it)

Amazon Cognito is AWS's login service: it stores users and passwords safely, shows the login, handles "forgot password" and gives the browser a signed **token** after login. API Gateway checks that token on every admin request, so the admin API is protected, not just the admin page.

For us it is minimal: one user pool, self-signup off, one admin account created by hand in the AWS console, no groups. On the frontend, Amplify's ready-made `<Authenticator>` component gives the login screen. Estimated time: 15–30 minutes.

The **Stripe webhook must not be behind Cognito** (Stripe cannot log in). It is protected by checking Stripe's signature with the webhook signing secret.

## 3. User flows

### Becoming a member

1. On the SEA site the visitor clicks **"Hazte socio"** (become a member) and enters name and email.
2. A Lambda creates a **Stripe Checkout** session for the membership price.
3. The visitor pays on Stripe's hosted page.
4. Stripe sends `checkout.session.completed` to our webhook.
5. The webhook Lambda verifies the signature, checks that `payment_status` is `paid`, and saves the member in DynamoDB with `paidAt` and `validUntil` (the next `academicYearEnd`).

### Buying an event ticket

1. The visitor picks an event and enters their email.
2. A Lambda checks whether that email belongs to an **active member** (`validUntil` in the future).
   - Member → Checkout session with the **member price**.
   - Not a member → Checkout with the **general price**, and the page shows a hint: "Socios pay €X less, join here."
3. The visitor pays; the webhook records the ticket and the discount given.

The price is always decided **in the Lambda, never in the browser**, so nobody can edit the page to get the discount.

### Admin

1. The admin logs in (Cognito).
2. They see the dashboard, manage events and change settings.

## 4. Admin dashboard

- **Banner:** "All memberships end on 31 August (X days left)", using the `academicYearEnd` setting. Every membership ends on the same date, so one countdown replaces any "expiring soon" list.
- **KPI cards:** active members, € from memberships, € from events, **not renewed yet** (members of the previous academic year who haven't paid for the current one).
- **Members table:** name, email, status (active, not renewed or expired), valid until, total spent. Filter by status.
- **"Not renewed yet" list:** names and emails, so SEA can remind them to renew.
- **Events table:** tickets sold, members vs non-members, revenue, total discount given to members.
- **Highlight stat:** "Members saved €X this year", which shows the membership is worth buying.
- **Optional:** payments-over-time chart, CSV export for the accountant.

## 5. Settings (configurable by SEA)

Stored as a single item in DynamoDB and editable from the dashboard:

| Setting | Example | Notes |
|---|---|---|
| `membershipName` | `Socio` | Shown on the public pages |
| `membershipPriceCents` | `3000` (€30) | Placeholder until SEA decides |
| `academicYearEnd` | `08-31` | Every membership is valid until the next occurrence of this date |
| `defaultMemberDiscount` | `{ "type": "PERCENT", "value": 20 }` or `{ "type": "FIXED", "valueCents": 500 }` | Used when an event has no explicit member price |
| `currency` | `eur` | |

## 6. Data model (DynamoDB)

Amounts are stored in **cents** (integers), as Stripe does.

**Members**: key `email`
- `name`, `stripeCustomerId`, `joinedAt`, `paidAt`, `validUntil`, `totalSpentCents`
- Status is derived from `validUntil`, compared with the current academic year:
  - **active**: `validUntil` is the end of the current academic year (or later)
  - **not renewed**: `validUntil` is the end of the *previous* academic year, so they were members last year but haven't paid this year
  - **expired**: anything older
- Renewing overwrites `paidAt` and `validUntil`; past payments stay in the Payments table.

**Events**: key `eventId`
- `name`, `date`, `generalPriceCents`, `memberPriceCents` (optional; otherwise use the default discount), `capacity` (optional)

**Payments**: key `paymentId` (Stripe Checkout session ID)
- `type` (`MEMBERSHIP` or `TICKET`), `email`, `amountCents`, `currency`, `eventId` (tickets only), `memberPrice` (true/false), `discountCents`, `createdAt`
- Using the Stripe session ID as the key makes the webhook **idempotent**: Stripe can retry a webhook, and a repeated delivery must not count a payment twice.

**Settings**: a single item (see section 5).

Checkout sessions carry `metadata` (`type`, `email`, `eventId`) so the webhook knows what was paid for.

## 7. API

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/public/settings` | none | Membership name and price for the public pages |
| `GET` | `/public/events` | none | Upcoming events with both prices |
| `POST` | `/checkout/membership` | none | Body `{ name, email }` → Checkout URL |
| `POST` | `/checkout/ticket` | none | Body `{ eventId, email }` → Checkout URL with the correct price |
| `POST` | `/stripe/webhook` | Stripe signature | Records payments |
| `GET` | `/admin/stats` | Cognito | KPI numbers |
| `GET` | `/admin/members` | Cognito | Members table |
| `GET` | `/admin/payments` | Cognito | Payment history |
| `GET` / `POST` | `/admin/events` | Cognito | List and create events |
| `GET` / `PUT` | `/admin/settings` | Cognito | Read and change settings |
| `GET` | `/admin/export.csv` | Cognito | Export (optional) |

## 8. AWS architecture

Region: **`eu-north-1` (Stockholm)**.

- **Amplify Hosting**: React frontend (public pages + admin dashboard)
- **Cognito**: one user pool, one admin user
- **API Gateway**: REST/HTTP API, Cognito authorizer on `/admin/*`
- **Lambda**: checkout, webhook and admin handlers
- **DynamoDB**: the four tables above
- **Secrets Manager or SSM Parameter Store**: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`. **Never commit these to the repo.**
- **Stripe (test mode)**: Checkout, webhooks. Test card `4242 4242 4242 4242`, any future date, any CVC.

What Stripe does for us: hosted payment page, receipts, payment status, card payments.

### Webhook safety rules

- Verify the `Stripe-Signature` header with the webhook signing secret, on the raw request body.
- Record each payment under its Checkout session ID, so a repeated delivery is counted once.
- Only count a session whose `payment_status` is `paid`.
- Prices come from our Settings and Events tables, never from the browser.

## 9. Afternoon priorities

1. **Must have:** membership Checkout → webhook → Members table → dashboard KPIs, behind Cognito.
2. **Should have:** events with the member-price check.
3. **Nice to have:** settings screen, "not renewed yet" list, chart, CSV export.

If time runs out after step 1, there is still a working demo.

### Splitting the work

Rule: **Nolan owns everything that runs on AWS; Leo owns everything else.** Each works in their own folder, so commits don't clash.

**Nolan: AWS, in [`backend/`](../backend/)**

1. DynamoDB: the four tables (section 6), and loading Leo's seed data.
2. Lambda: Checkout for membership and tickets, the Stripe webhook (following the webhook safety rules in section 8), and the admin endpoints.
3. API Gateway: every route in section 7, with the Cognito authorizer on `/admin/*`.
4. Cognito: the user pool and the single admin account.
5. Secrets Manager: the Stripe secret key and webhook signing secret.
6. Amplify Hosting: connect the repository and publish the site from `frontend/`.
7. In Stripe: register the API Gateway webhook URL and its events.

**Leo: everything that isn't AWS, in [`frontend/`](../frontend/)**

1. The React site: "Hazte socio" page, events page, success and cancel pages, and the admin dashboard (KPI cards, members table with active / not renewed / expired, renewal countdown, events table, settings screen), with Amplify's `<Authenticator>` as the login screen.
2. Stripe account in test mode: the membership product and price, and the API keys.
3. Seed data: fake members, events and payments as a JSON file (see "Seed data" below).
4. README, demo script, submission-form text, and the optional video and slides.

**How we connect**

- **The contract is section 7 (API).** If either of us needs to change a path or a request/response shape, we change section 7 first and tell the other. Leo builds against fake data until the API is live.
- **Nolan → Leo:** the API URL and the Cognito user pool ID and app client ID (not secret).
- **Leo → Nolan:** the Stripe test secret key, typed by Leo directly into Secrets Manager or given in private. **Never in the repository or a chat.**
- **Git:** pull before starting, push small commits often, and stay inside your own folder. Shared files (`README.md`, this plan): pull right before editing.

**Last hour (together):** deploy, fill in the README and the submission form, rehearse the demo.

### Seed data

A few dozen fake members (some active this academic year, some from last year who haven't renewed, a few older expired ones), 3–4 events with general and member prices, and a mix of past payments, so the dashboard looks realistic from the start.

## 10. Demo script (about 2 minutes)

1. Show the admin dashboard (logged in via Cognito): members, income, who hasn't renewed yet, and the countdown to 31 August.
2. On a phone, open the public page and click **"Hazte socio"**; pay with the test card.
3. Back on the dashboard: the new member appears and the KPIs update.
4. Buy an event ticket with that member's email → the member price is applied automatically.
5. Buy the same ticket with a non-member email → general price, plus the "join and save" hint.
6. Point at "Members saved €X this year" and the settings screen: "SEA can set its own prices."

## 11. Known limitations and next steps

- **Member check is an email lookup.** Someone could type a member's email to get the discount. Next step: email a one-time code to confirm ownership before applying the member price.
- **No renewal reminders.** Next step: a "renew your membership" email to everyone in the "not renewed yet" list, plus one before 31 August to active members (EventBridge Scheduler + Lambda + SES). Stripe's built-in reminders only cover invoices and subscriptions, not our one-time Checkout payments.
- **No refunds flow** yet; handled manually in the Stripe dashboard.
- Possible integrations with other modules: member list from Module 3, events from Module 4.

## Open questions

To confirm with SEA:

- What are members called (socio, partner, miembro)?
- Membership price, and on which date does the academic year end? (Assumed: 31 August.)
- Which events charge entry, and how big is the member discount?
- What other benefits do members get?
- Is there ever a per-club fee, or always one fee for the whole association? (Assumed: one fee.)
