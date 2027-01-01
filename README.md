# Pibixo Backend

Standalone API foundation for Pibixo's client enquiry and service-delivery workflow. This project is separate from the approved website so frontend work remains untouched.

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
- `POST /api/v1/admin/auth/login` — verifies admin credentials and issues a 15-minute JWT
- `GET /api/v1/admin/auth/me` — returns the authenticated admin identity
- `GET /api/v1/admin/overview` — dashboard summary counts and recent enquiries
- `GET /api/v1/admin/enquiries` — paginated enquiry list, optionally filtered by status
- `PATCH /api/v1/admin/enquiries/:id` — update enquiry status
- `DELETE /api/v1/admin/enquiries/:id` — delete an enquiry
- `GET|POST /api/v1/admin/clients` — list or create clients
- `GET|PATCH|DELETE /api/v1/admin/clients/:id` — read, update, or delete a client
- `GET|POST /api/v1/admin/projects` — list or create projects
- `GET|PATCH|DELETE /api/v1/admin/projects/:id` — read, update, or delete a project

All `/api/v1/admin/*` management routes require `Authorization: Bearer <token>`. List endpoints support `page` and `limit` (maximum 100). Project lists can also filter by `status` or `clientId`.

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
5. Set `JWT_SECRET` to a random secret of at least 32 characters. Keep it private.
6. Add your chosen `ADMIN_EMAIL` and a unique `ADMIN_PASSWORD` (at least 12 characters) to `.env`, then run `npm run admin:create` once. The password is hashed with bcrypt before storage. Remove `ADMIN_PASSWORD` from `.env` immediately after the account is created; keep `ADMIN_EMAIL` if desired.
7. Generate the Prisma client with `npm run db:generate`.
8. The initial schema and admin-user migration are already applied to the Pibixo Supabase project. Verify with `npx prisma migrate status`. Do **not** run `db push` or replay applied SQL migrations.
9. Run `npm run dev`.

## Admin dashboard

The React + TypeScript admin interface lives in `admin-dashboard/`. Start the API with `npm run dev` from the repository root, then run `npm install && npm run dev` inside `admin-dashboard/`. Open `http://localhost:5173`. Vite proxies API requests to `http://localhost:4000`. See `admin-dashboard/README.md` for production deployment notes.

## Commands

- `npm run dev` — development server
- `npm run build` — TypeScript build
- `npm test` — tests
- `npm run db:validate` — validate Prisma schema
- `npx prisma migrate status` — inspect migration history
- `npm run db:studio` — Prisma Studio
- `npm run admin:create` — create the first admin using `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `.env` (one-time setup)

## Data model

- `Enquiry` — website contact submissions and lead pipeline status
- `Client` — customer records
- `Project` — delivery tracking linked to clients

## Security and deployment notes

- Never commit `.env` or credentials.
- Set `CORS_ORIGIN` to the exact website origin(s) before deployment.
- Use the Supabase Session Pooler with TLS for the persistent API service. `DIRECT_URL` is used by Prisma CLI migration operations.
- Admin passwords are bcrypt-hashed; JWT access tokens expire after 15 minutes; login is rate-limited. Never expose `JWT_SECRET` or database URLs to browser code.
- The `AdminUser` table has RLS enabled and no public policies. Admin data is accessed only by this server-side API.
- Email notifications are intentionally deferred until the database and recipient address are configured.
- Free hosting/database plans have quotas, sleep/compute limits, and terms that can change. This project does not create paid resources or external accounts.
