# backend/ (owner: Nolan)

Everything that runs on AWS, in Region `eu-north-1`: DynamoDB tables, Lambda functions, API Gateway, Cognito, Secrets Manager and Amplify Hosting.

What to build and why: [docs/PLAN.md](../docs/PLAN.md), sections 6 (data model), 7 (API), 8 (AWS architecture and webhook safety rules) and "Splitting the work".

Never commit Stripe keys or any other secret here; they live in AWS Secrets Manager.

## What is live

One SAM stack (`the-nuts`): `template.yaml`, code in `src/`, tests in `test/` (`node --test test/*.test.mjs`).

| Route | Login | What it does |
|---|---|---|
| `GET /public/settings` | no | Membership name, price, valid-until date |
| `POST /checkout/membership` | no | Stripe Checkout for the yearly fee |
| `GET /public/events` | no | Upcoming events with general and member price (`src/events.mjs`) |
| `POST /checkout/event` | no | Stripe Checkout for a ticket; member price if the email is an active member |
| `POST /stripe/webhook` | Stripe signature | Records paid memberships and tickets, once each |
| `GET /admin/stats` | Cognito | KPIs (revenue = membership fees only) |
| `GET /admin/members` | Cognito | Members with status |
| `GET /admin/events` | Cognito | Tickets sold, revenue and attendees per event |

The sample events are in code (`src/events.mjs`). Changing them means a redeploy.

**Demo data:** 20 fake members and 39 fake payments (`@example.com`, `paymentId` starting with `demo_`, all with `demo = true`). To remove them, delete every item with `demo = true` from both tables.
