# Orosi API

NestJS 12 · Prisma 7 · PostgreSQL 17. Global prefix `/api`, Swagger at `/api/docs`.

```bash
cp .env.example .env
pnpm prisma:generate
pnpm prisma:migrate          # dev: applies prisma/migrations and creates new ones
pnpm prisma:seed             # Example Tower fixture
pnpm start:dev
```

Rules the code and the database enforce together:

- Journal entries balance per fund (service + deferred DB trigger); entries, lines, approvals, evidence and audit are append-only (DB triggers).
- A closed period accepts no entries and cannot be reopened. Corrections are reversing entries in the open period.
- The maker of an expense can never approve it. Bands A/B/C decide how many approvals and quotes are needed.
- Amounts are integer rials; JSON carries them as decimal strings.
- Sign-in is SMS OTP; accounts exist only through an invite. In development every code equals `OTP_DEV_CODE`.

## Vercel

Deployed as the `orosi-api` Vercel project (root `apps/api`, NestJS preset). `pnpm run vercel-build` generates the
Prisma client, runs `prisma migrate deploy` (+ the demo seed when `SEED_DEMO=true`) on production builds, then
`nest build`. See [VERCEL.md](../../VERCEL.md).
