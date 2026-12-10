# Pybit Backend

Standalone API foundation for Pybit's client enquiry and service-delivery workflow. This project is separate from the approved website so frontend work remains untouched.

## Stack

- Node.js 20+ / TypeScript
- Fastify REST API
- PostgreSQL on Supabase (free tier)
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
4. In the Supabase Dashboard, open **Connect** and copy the **Session Pooler** connection string. Set both `DATABASE_URL` and `DIRECT_URL` in `.env` to that server-side connection string. Never paste credentials into chat or commit `.env`.
5. Generate the Prisma client with `npm run db:generate`.
6. The initial schema is already applied to the Pybit Supabase project. On the first configured machine, register that existing migration with `npx prisma migrate resolve --applied 20261210193000_init`, then verify with `npx prisma migrate status`. Do **not** run `db push` or replay the SQL migration.
7. Run `npm run dev`.

## Commands

- `npm run dev` — development server
- `npm run build` — TypeScript build
- `npm test` — tests
- `npm run db:validate` — validate Prisma schema
- `npx prisma migrate status` — inspect migration history
- `npm run db:studio` — Prisma Studio

## Data model

- `Enquiry` — website contact submissions and lead pipeline status
- `Client` — customer records
- `Project` — delivery tracking linked to clients

## Security and deployment notes

- Never commit `.env` or credentials.
- Set `CORS_ORIGIN` to the exact website origin(s) before deployment.
- Use the Supabase Session Pooler with TLS for the persistent API service. `DIRECT_URL` is used by Prisma CLI migration operations.
- Admin authentication and protected management endpoints are intentionally a later phase; no public CRUD access to clients/projects is exposed.
- Email notifications are intentionally deferred until the database and recipient address are configured.
- Free hosting/database plans have quotas, sleep/compute limits, and terms that can change. This project does not create paid resources or external accounts.
