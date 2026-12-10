# Pybit Backend

Standalone API foundation for Pybit's client enquiry and service-delivery workflow. This project is separate from the approved website so frontend work remains untouched.

## Stack

- Node.js 20+ / TypeScript
- Fastify REST API
- PostgreSQL (free-tier hosted database can be connected later)
- Prisma ORM
- Zod request validation
- Helmet, CORS allowlist, and rate limiting
- Vitest for API tests

## Current API

- `GET /health` — process health (does not require a database)
- `GET /ready` — readiness check; returns `503` until PostgreSQL is connected
- `POST /api/v1/contact` — validates and stores a contact enquiry

Contact payload:

```json
{
  "name": "Aarav Sharma",
  "email": "aarav@example.com",
  "company": "Example Co",
  "service": "web-development",
  "message": "We need a new company website."
}
```

Allowed `service` values: `web-development`, `app-development`, `software-development`, `cybersecurity`, `automation`, `graphic-design`, `other`.

## Local setup

1. Install Node.js 20 or newer.
2. Run `npm install`.
3. Copy `.env.example` to `.env` and configure values.
4. Set `DATABASE_URL` to a PostgreSQL connection string.
5. Run `npm run db:generate` and `npm run db:push` (or use migrations for a production workflow).
6. Run `npm run dev`.

## Commands

- `npm run dev` — development server
- `npm run build` — TypeScript build
- `npm test` — tests
- `npm run db:validate` — validate Prisma schema
- `npm run db:studio` — Prisma Studio

## Data model

- `Enquiry` — website contact submissions and lead pipeline status
- `Client` — customer records
- `Project` — delivery tracking linked to clients

## Security and deployment notes

- Never commit `.env` or credentials.
- Set `CORS_ORIGIN` to the exact website origin(s) before deployment.
- Use a managed PostgreSQL TLS connection string.
- Admin authentication and protected management endpoints are intentionally a later phase; no public CRUD access to clients/projects is exposed.
- Email notifications are intentionally deferred until the database and recipient address are configured.
- Free hosting/database plans have quotas, sleep/compute limits, and terms that can change. This project does not create paid resources or external accounts.
