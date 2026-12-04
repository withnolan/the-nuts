# backend/ (owner: Nolan)

Everything that runs on AWS, in Region `eu-north-1`: DynamoDB tables, Lambda functions, API Gateway, Cognito, Secrets Manager and Amplify Hosting.

What to build and why: [docs/PLAN.md](../docs/PLAN.md), sections 6 (data model), 7 (API), 8 (AWS architecture and webhook safety rules) and "Splitting the work".

Never commit Stripe keys or any other secret here; they live in AWS Secrets Manager.
