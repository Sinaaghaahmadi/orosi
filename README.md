# اُرُسی · Orosi

> Vercel demo deployment (landing `/`, panel `/app`, API `/api` on one domain): see [VERCEL.md](VERCEL.md).

Building fiduciary-finance platform for Tehran's luxury towers. Monorepo, v0.3.0.

| App | Stack | Dev URL | Prod path (nginx) |
| --- | --- | --- | --- |
| `apps/landing` | Next.js 16 · next-intl (fa default, `/en`) | http://localhost:3000 | `/` |
| `apps/panel` | Next.js 16 PWA · mobile-first (phone-width even on desktop) | http://localhost:3002/app | `/app` |
| `apps/api` | NestJS 12 · Prisma 7 · PostgreSQL 17 | http://localhost:3001/api · Swagger at `/api/docs` | `/api` |
| `packages/tokens` | Design-system CSS custom properties (light/dark) | — | — |
| `infra/nginx` | One-domain, path-based reverse proxy | — | `:80` |

## Quick start (local dev)

Requirements: Node ≥ 22, pnpm 10 (`corepack enable`), Docker Desktop.

```bash
pnpm install
cp .env.example .env            # defaults work for local dev
make db                         # Postgres 17 + Adminer (http://localhost:8080)
pnpm --filter api prisma:generate
pnpm db:migrate                 # applies prisma/migrations
pnpm db:seed                    # Example Tower: 64 units, Aban 1405 closed & published, Azar open
pnpm dev                        # api :3001, landing :3000, panel :3002
```

Panel in dev talks to the API directly (`apps/panel/.env.development` → `NEXT_PUBLIC_API_URL=http://localhost:3001/api`);
API CORS allows `http://localhost:3002` by default.

### Sign in (dev)

OTP is never sent in development; with `OTP_DEV_CODE=123456` (default in `.env.example`) any seeded phone signs in with code **123456**.

| Role | Phone | Who |
| --- | --- | --- |
| Owner (unit 1204, 210 m²) | 0912 000 0001 | نیلوفر آزمون |
| Manager | 0912 000 0002 | |
| Accountant | 0912 000 0003 | |
| Board ×3 | 0912 000 0004 / 05 / 06 | one approval on the pending band-C expense already recorded |
| Admin | 0912 000 0009 | |

Sign-in is invite-only: a phone that is neither a user nor an open invite is refused.

## Full stack with Docker (what production looks like)

```bash
make up          # docker compose up -d --build  →  http://localhost  (/, /app, /api, /api/docs)
make logs
make down
```

Compose runs `db → migrate (prisma migrate deploy) → api → landing + panel → nginx`.
Set `JWT_SECRET`, `POSTGRES_PASSWORD`, `PUBLIC_HOST`, `COOKIE_SECURE=true` in `.env` before any real deployment;
leave `OTP_DEV_CODE` empty in production so the dev code is disabled.

Seed the Dockerized database once: `docker compose exec api pnpm prisma:seed`.

## Domain rules the code enforces

- **Double-entry journal, balanced per fund** (OPERATING / RESERVE / SPECIAL). `JournalService.assertBalanced` + a deferred DB constraint trigger.
- **Append-only ledger.** `JournalEntry`, `JournalLine`, `Approval`, `Evidence`, `AuditEvent` reject UPDATE/DELETE at the database (triggers in `20261110000100_append_only`). Corrections are reversal entries.
- **Forward-only monthly close** with a SHA-256 hash chain over entries; close issues one immutable statement per unit (only `status` may change afterwards) and opens the next period.
- **Maker-checker expenses.** Bands: A ≤ 20M toman (1 approval, manager or board) · B ≤ 100M toman (1 board approval + 1 quote) · C above (2 board approvals + 2 quotes). The maker never approves their own; a rejection needs a reason ≥ 10 chars. Final approval posts the entry, and re-checks the fund balance under the building ledger lock: a fund never goes negative.
- **Maker-checker payments.** A payment the manager records waits (`PENDING`) until an accountant confirms it against the bank (or rejects it with a reason); one the accountant records posts at once. Nobody confirms their own.
- **Statement status is derived.** `statements/statement-status.ts` spreads what a unit has paid over its statements oldest first (D-60) after every payment, reversal and close; a statement not fully paid becomes `OVERDUE` the day after its due date (swept on read, so no scheduler is needed on Vercel or Docker).
- **Money is integer rials** in the DB (`Decimal(24,0)`), crosses JSON as decimal strings, is `bigint` in services, and is displayed in tomans with Persian digits. Charges are issued in whole tomans.
- **Jalali fiscal periods** (Asia/Tehran). `common/jalali.ts` is a self-contained jalaali port.
- **OTP sign-in only via invite**; httpOnly cookie `orosi_session` (JWT with a session id; signing out revokes it); building-scoped RBAC (`RolesGuard`); the admin who creates a building is its admin. Code requests are limited per phone (30 s) and per client address (`OTP_IP_MAX_PER_15MIN`, default 30).
- **Lobby & owners see percentages, not names.** Owner-audience ledger aggregates other units' lines and merges other units' charges and payments into one row per month and kind.
- Service worker never caches `/api/*`.

## Repo layout

```
apps/
  api/        NestJS — src/{auth,buildings,periods,journal,expenses,statements,health,common,prisma}
              prisma/{schema.prisma,migrations,seed.ts}
  landing/    Next.js — src/app/[locale]/{page,story}, messages/{fa,en}.json
  panel/      Next.js — src/app/{page (sign-in),(app)/{home,statements,building,console,help},offline}
packages/
  tokens/     tokens.css
infra/nginx/  nginx.conf + conf.d/orosi.conf
.github/workflows/ci.yml   lint · typecheck · test · build against a Postgres service
```

## Scripts

`pnpm dev | build | lint | typecheck | format` · `pnpm db:up | db:migrate | db:seed | db:studio` · `pnpm stack:up | stack:down | stack:logs` — or the `make` targets with the same names.

## Not in this version

Real SMS/OTP provider, bank-statement import & reconciliation, file upload for evidence (only SHA-256 fingerprints are stored), passkey / e-mail sign-in, lobby display, PDF statements, subdomain routing (nginx file explains the split).
