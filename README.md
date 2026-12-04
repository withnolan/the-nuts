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
- He Ye
