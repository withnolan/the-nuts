# The Nuts

Hackathon project by team **The Nuts** for the AWS Student Builder Group at UC3M.

> 🚧 Work in progress. This README will be updated as the project takes shape.

## The challenge

**Hackathon AWS x SEA: "La plataforma digital de SEA"** (SEA's digital platform)

SEA needs its own online platform. In this hackathon each team picks **one module** of that platform and builds it end to end on AWS.

- **One afternoon, no previous experience needed**
- **Solo or in pairs**: teams of at most 2 people
- **AWS Builder Center + $100** in AWS credits for the console
- AI coding assistants are optional; the organizers suggest Kiro, AWS's AI IDE

### The six modules (pick one)

| # | Module | Description |
|---|---|---|
| 1 | **Web pública** (Public website) | The face of SEA: clubs, events and how to join. |
| 2 | **Solicitudes** (Applications) | A form and workflow for new members to apply. |
| 3 | **Miembros y roles** (Members and roles) | A database of members per club, with roles and permissions. |
| 4 | **Calendario compartido** (Shared calendar) | Events from every club in one place. |
| 5 | **Panel de cuotas** (Fees dashboard) | Tracking members' fees and payments. |
| 6 | **Comunicación entre clubs** (Inter-club communication) | Announcements and channels between clubs. |

## What it does

A fees and payments platform for **SEA (Spanish Entrepreneurship Association)**. People can pay a yearly fee to become a **socio** (member), and members get a discount on event tickets. All payments go through **Stripe**, and an admin dashboard shows SEA who has paid, what has been collected and which memberships are about to expire.

The full plan (features, payment flows, data model, scope and demo script) is in [`docs/PLAN.md`](docs/PLAN.md).

## Live demo

_TODO: add the deployed URL once it's live._

## Challenge module

**Module 5: Panel de cuotas** (Fees dashboard): tracking members' fees and payments.

We track the money; membership status is derived from the payment.

## Built with

- **AWS** (Region `eu-north-1`, Stockholm)
  - **Amplify Hosting**: hosts the web frontend
  - **Cognito**: login for the admin dashboard only (one admin account, no roles)
  - **API Gateway + Lambda**: Checkout creation, Stripe webhook, dashboard data
  - **DynamoDB**: members, events, payments and settings
  - **Secrets Manager or SSM Parameter Store**: Stripe secret key and webhook signing secret
- **Stripe** (test mode): Checkout for memberships and event tickets, webhooks for payment confirmation
- **React** frontend (planned)

> **Stack not final.** The list above is the plan in [`docs/PLAN.md`](docs/PLAN.md). The existing [`pagos/`](pagos/) backend uses **FastAPI + PostgreSQL** instead of Lambda + DynamoDB; we still need to pick one (see "Payments with Stripe" below).

## Architecture

Planned design (see [`docs/PLAN.md`](docs/PLAN.md) for details):

```mermaid
flowchart LR
  user[Visitor / member] -->|Join or buy ticket| web[React site on Amplify]
  admin[SEA admin] -->|Logs in via Cognito| web
  web -->|API calls| api[API Gateway]
  api --> lambda[Lambda functions]
  lambda -->|Create Checkout session| stripe[Stripe]
  user -->|Pays on Stripe Checkout| stripe
  stripe -->|Webhook: payment completed| api
  lambda <--> db[(DynamoDB)]
```

- Public endpoints create Stripe Checkout sessions. The **backend** decides the ticket price (member or general), never the browser.
- Stripe calls a webhook after each successful payment, and a Lambda records it in DynamoDB.
- Admin endpoints are protected by a Cognito authorizer on API Gateway. The webhook is not behind Cognito; it is protected by verifying Stripe's signature instead.

## Getting started

```bash
git clone https://github.com/withnolan/the-nuts.git
cd the-nuts
```

_TODO: install and run instructions._

## Deployment

_TODO: how the app is deployed to AWS._

## Team

- Shengyu Nolan Chen
- He Ye (Leo)

---

# Team notes

Everything we need to remember for the hackathon. This repository is **public**, so private things are left out on purpose: the entry QR code, the team join code, AWS account IDs, passwords and sign-in codes.

## Hackathon checklist (due before Friday 4 December)

| Task | Status |
|---|---|
| Sign up on Meetup (use the same full name as on the hackathon page) | ⚠️ **Pending** |
| AWS Builder Center profile + join "AWS Student Builder Group at UC3M" | ✅ Done |
| AWS account ready: MFA on the root user + an AWS Budgets alert | ✅ Done |
| AI coding assistant installed (Claude Code) | ✅ Done |
| Team created: **The Nuts** (Shengyu Nolan Chen, He Ye) | ✅ Done |
| Check-in registered on the hackathon page | ✅ Done |

## How the hackathon works

1. **Pick one module** of the SEA platform (see "The challenge" above).
2. **Build it** (with Claude Code as the AI assistant).
3. **Push the code** to this repository.
4. **Deploy it on AWS** so it has a public URL (for a website, AWS Amplify is the simplest).
5. **Submit** on the hackathon page. One person submits for the whole team, and it can be updated until the deadline.

### Submission form ("Entrega del proyecto")

| Field | What to put |
|---|---|
| Repositorio (required) | `https://github.com/withnolan/the-nuts` |
| Demo desplegada | The public URL of the deployed app |
| Vídeo (optional) | Link to a demo video |
| Presentación (optional) | Link to slides |
| Módulo del reto | 5 · Panel de cuotas |
| Servicios de AWS usados | e.g. Amplify, Lambda, DynamoDB |
| Qué habéis hecho | Short description of what we built |

## AWS: what it is and how we use it

- **AWS (Amazon Web Services)** rents computers and services over the internet. Our app runs there so anyone can open it with a link.
- **AWS console** is the website to see and manage what's running in the account. We mostly work from the command line (AWS CLI) and use the console to check results.
- **AWS Builder Center** is AWS's community site, where the hackathon group lives.
- The hackathon gives **$100 in AWS credits**.

### Our account setup

- We use the **new AWS experience**: we sign in with a social provider (Google/GitHub) and our account lives inside a **project**. Projects and settings are managed at [settings.aws.com](https://settings.aws.com/).
- On the sign-in page, choose **Types → Projects** and pick our project.
- **Region: `eu-north-1` (Stockholm).** Everything must be created in this Region.
- AWS CLI profile: `default`.

### Rules of the new AWS experience (from the AWS Agent Toolkit)

- Create every resource in `eu-north-1`. The only exception: CloudFront (global), and WAF / CloudWatch Logs linked to it, can be in `us-east-1`.
- No Lambda@Edge, no CloudFormation StackSets, no cross-Region replication, no multi-Region keys, no Route 53 geolocation/latency/failover routing.
- **Not available in `eu-north-1`:** Amazon Rekognition, Amazon Textract, Amazon Personalize, AWS App Runner.
- If a service doesn't work, check the plan with `aws freetier get-account-plan-state`, then the [list of supported services](https://docs.aws.amazon.com/accounts/latest/reference/supported-services-sign-up-new.html).
- If things suddenly give "Access Denied", check whether a **spend limit** paused the project (AWS Settings → Billing).
- **After the hackathon, delete what we created** so it doesn't keep costing money.

## Developer setup (redo on each computer)

### 1. AWS CLI

Install: <https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html>

```bash
aws configure set region eu-north-1 --profile default
```

```bash
aws login --region eu-north-1 --profile default
```

On a machine without a browser (e.g. a cloud session), add `--remote`: it prints a link to open on another device, then asks for the code that page shows.

Check it works:

```bash
aws sts get-caller-identity --profile default
```

Sign-in lasts **12 hours** and renews automatically for up to **90 days**.

### 2. AWS Agent Toolkit (AWS skills + AWS MCP server for Claude Code)

Official instructions: <https://github.com/aws/agent-toolkit-for-aws/blob/main/setup-instructions/setup.md>

```bash
aws configure agent-toolkit --yes --region us-east-1 --profile default
```

(The Agent Toolkit service only runs in `us-east-1`; that's fine, our resources still go in `eu-north-1`.)

Then, in `~/.claude.json`, add this to the `aws-mcp` server entry:

```json
"env": { "AWS_MCP_PROXY_PROFILES": "default" }
```

Check it works:

```bash
aws agent-toolkit list-available-skills --region us-east-1 --profile default
```

### 3. Ponytail plugin for Claude Code

[Ponytail](https://github.com/dietrichgebert/ponytail) makes the AI write the simplest code that works (no extra abstractions, but keeps validation, error handling and tests). Adds `/ponytail-review`, `/ponytail-audit`, `/ponytail-debt`, `/ponytail-gain`, `/ponytail-help`.

In Claude Code, send these as **two separate messages**:

```
/plugin marketplace add DietrichGebert/ponytail
```

```
/plugin install ponytail@ponytail
```

Then start a new session (or run `/reload-plugins`) and try `/ponytail-help`. Its hooks need **Node.js** installed.

## Payments with Stripe (`pagos/`)

`pagos/` is a ready-made Stripe payments backend (FastAPI + PostgreSQL, 52 tests), adapted from a generic template. Full instructions in Spanish: [pagos/README.md](pagos/README.md). Security notes: [pagos/SEGURIDAD.md](pagos/SEGURIDAD.md).

How it maps to **Module 5, Panel de cuotas**:

| Fees need | What the template gives |
|---|---|
| Monthly membership fee | Stripe subscription via `POST /pagos/checkout` with a monthly price |
| One-off fee | Same endpoint with a one-time price |
| Is this member up to date? | `GET /suscripciones/estado` → `has_access`, status, period end |
| Member's payment history | `GET /pagos/mis-pagos` |
| Member changes card / cancels | `POST /pagos/portal` (Stripe customer portal) |
| Payment confirmed, failed, refunded | `POST /webhooks/stripe` keeps the database in sync |

Not included yet (what we still build for the dashboard): an admin view listing **all** members and their fee status, and the frontend pages.

Rules:

- Use Stripe **test mode** only (`sk_test_` / `rk_test_` keys, test card `4242 4242 4242 4242`).
- Keys go in `pagos/backend/.env`, which is git-ignored. **Never commit real keys**; this repository is public.
- The browser never sends amounts, only a `price_id` from the allow-list `STRIPE_ALLOWED_PRICE_IDS`.
- A payment counts as done only when the webhook says so, not when the user lands on the success page.
- On AWS: App Runner is **not** available in `eu-north-1`, so the backend needs another option (e.g. Lambda or ECS).

Quick start (needs Python 3.11+, Docker and the Stripe CLI):

```bash
cd pagos && docker compose up -d
```

```bash
cd pagos/backend && python -m venv .venv && source .venv/bin/activate && pip install -r requirements-dev.txt && cp .env.example .env
```

```bash
cd pagos/backend && pytest
```

## Reminders

- ⚠️ Confirm the **Meetup** signup.
- Module chosen: **5, Panel de cuotas**.
- The entry QR code is personal: don't share it.
- Only share the team join code with people we want on the team.
- Clean up AWS resources after the event.
