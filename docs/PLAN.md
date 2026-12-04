# Project plan: SEA fees and payments platform

Module 5 of the Hackathon AWS x SEA: **Panel de cuotas** (Fees dashboard), *tracking members' fees and payments*.

This document collects everything we have decided so far. Things SEA has not defined yet are listed under [Open questions](#open-questions) and are designed as **settings**, not hard-coded values.

## 0. Note: the existing `pagos/` backend

`main` already has [`pagos/`](../pagos/), a Stripe backend adapted from a generic template (FastAPI + PostgreSQL, with tests). It differs from this plan in two ways, which we still need to settle:

| | This plan | `pagos/` today |
|---|---|---|
| Backend and database | Lambda + DynamoDB | FastAPI + PostgreSQL (App Runner is not available in `eu-north-1`, so it would need Lambda or ECS) |
| Membership billing | One-time yearly payment | Stripe subscription (monthly price) or one-time price |

Either way, the product described below (membership + member-priced event tickets + admin dashboard) stays the same. `pagos/` already covers Checkout, webhooks and payment history; it does not yet have the admin view of all members, event tickets with member pricing, or the frontend.

## 1. The idea

SEA (Spanish Entrepreneurship Association) needs to collect money and know who has paid. As far as we know, there are two kinds of payment:

1. **Annual membership.** A person pays a yearly fee to become a member. We call them **"socio"** for now (the usual word in Spanish associations); the name is a setting, so SEA can change it to partner, miembro, etc.
2. **Event tickets.** Events can have an entry fee, with a **general price** and a cheaper **member price**.

Members get discounts on events (and possibly other things later). There is **one fee for the whole association**, not one per club.

Pitch: *"Pay once a year, save on every event, and SEA sees all its income at a glance."*

## 2. Decisions so far

| Topic | Decision | Why |
|---|---|---|
| Payments | **Stripe**, in test mode for the hackathon | Hosted payment page, receipts, card and SEPA support; no payment form to build |
| Membership billing | **One-time yearly payment**, not an auto-renewing subscription | Simpler; students tend to dislike auto-renew |
| Roles system | **None.** Only one admin login; members never log in | Roles and permissions are Module 3, another team's job |
| Login | **Cognito**, only to protect the admin dashboard | The dashboard shows personal data (GDPR) and has buttons that create payments and change records |
| Unknown pricing | Everything configurable in a **Settings** record | SEA has not decided prices, names or validity yet |
| Scope | We track the money; membership status comes from the payment | Keeps us in Module 5 instead of overlapping Modules 2 (applications) and 4 (calendar) |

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
5. The webhook Lambda verifies the signature and saves the member in DynamoDB with `paidAt` and `validUntil`.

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
3. Optional: "Mark as paid (cash)" for people who pay in person.

## 4. Admin dashboard

- **KPI cards:** active members, € from memberships, € from events, memberships expiring in the next 30 days.
- **Members table:** name, email, status (active or expired), valid until, total spent. Filter by status.
- **Events table:** tickets sold, members vs non-members, revenue, total discount given to members.
- **Highlight stat:** "Members saved €X this year", which shows the membership is worth buying.
- **Optional:** payments-over-time chart, CSV export for the accountant.

## 5. Settings (configurable by SEA)

Stored as a single item in DynamoDB and editable from the dashboard:

| Setting | Example | Notes |
|---|---|---|
| `membershipName` | `Socio` | Shown on the public pages |
| `membershipPriceCents` | `3000` (€30) | Placeholder until SEA decides |
| `validityMode` | `12_MONTHS` or `ACADEMIC_YEAR` | Academic year ends on `academicYearEnd` |
| `academicYearEnd` | `08-31` | Only used with `ACADEMIC_YEAR` |
| `defaultMemberDiscount` | `{ "type": "PERCENT", "value": 20 }` or `{ "type": "FIXED", "valueCents": 500 }` | Used when an event has no explicit member price |
| `currency` | `eur` | |

## 6. Data model (DynamoDB)

Amounts are stored in **cents** (integers), as Stripe does.

**Members**: key `email`
- `name`, `stripeCustomerId`, `joinedAt`, `paidAt`, `validUntil`, `totalSpentCents`
- Status is derived: active if `validUntil` is in the future.

**Events**: key `eventId`
- `name`, `date`, `generalPriceCents`, `memberPriceCents` (optional; otherwise use the default discount), `capacity` (optional)

**Payments**: key `paymentId` (Stripe Checkout session ID)
- `type` (`MEMBERSHIP` or `TICKET`), `email`, `amountCents`, `currency`, `eventId` (tickets only), `memberPrice` (true/false), `discountCents`, `method` (`STRIPE` or `CASH`), `createdAt`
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
| `POST` | `/admin/payments/cash` | Cognito | Record an in-person payment |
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

What Stripe does for us: hosted payment page, receipts, payment status, card and SEPA Direct Debit.

## 9. Afternoon priorities

1. **Must have:** membership Checkout → webhook → Members table → dashboard KPIs, behind Cognito.
2. **Should have:** events with the member-price check.
3. **Nice to have:** settings screen, "expiring soon" list, cash payments, chart, CSV export.

If time runs out after step 1, there is still a working demo.

### Splitting the work

- **Person A (backend):** DynamoDB tables, seed data, Checkout Lambdas, webhook, Stripe setup.
- **Person B (frontend):** public "Hazte socio" and events pages, admin dashboard, Cognito login.
- **Last hour:** deploy, fill in the README, rehearse the demo.

### Seed data

A few dozen fake members (some active, some expired, some expiring soon), 3–4 events with general and member prices, and a mix of past payments, so the dashboard looks realistic from the start.

## 10. Demo script (about 2 minutes)

1. Show the admin dashboard (logged in via Cognito): members, income, expiring memberships.
2. On a phone, open the public page and click **"Hazte socio"**; pay with the test card.
3. Back on the dashboard: the new member appears and the KPIs update.
4. Buy an event ticket with that member's email → the member price is applied automatically.
5. Buy the same ticket with a non-member email → general price, plus the "join and save" hint.
6. Point at "Members saved €X this year" and the settings screen: "SEA can set its own prices."

## 11. Known limitations and next steps

- **Member check is an email lookup.** Someone could type a member's email to get the discount. Next step: email a one-time code to confirm ownership before applying the member price.
- **No automatic renewal.** Next step: "your membership expires soon" email (EventBridge Scheduler + Lambda + SES), or Stripe's own reminders.
- **No refunds flow** yet; handled manually in the Stripe dashboard.
- Possible integrations with other modules: member list from Module 3, events from Module 4.

## Open questions

To confirm with SEA:

- What are members called (socio, partner, miembro)?
- Membership price, and does it last 12 months or until the end of the academic year?
- Which events charge entry, and how big is the member discount?
- What other benefits do members get?
- Is there ever a per-club fee, or always one fee for the whole association? (Assumed: one fee.)
