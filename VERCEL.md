# Orosi on Vercel (demo / staging)

The Docker + nginx stack (`docker-compose.yml`, `infra/nginx`) is still the production target. This file describes the
Vercel deployment, which keeps the same one-domain layout as nginx:

| Path | Served by | Vercel project (root directory) |
|---|---|---|
| `/` , `/en`, … | landing (Next.js 16, next-intl) | `orosi` → `apps/landing` — **owns the domain** (`orosi-sandy.vercel.app`) |
| `/app/*` | panel PWA (Next.js 16, `basePath: /app`) | `orosi-panel` → `apps/panel` |
| `/api/*` | API (NestJS 12 + Prisma 7, one Vercel Function) | `orosi-api` → `apps/api` |

The landing project proxies `/app` and `/api` to the other two projects (`rewrites.beforeFiles` in
`apps/landing/next.config.ts`), so the browser only ever talks to one origin and the `orosi_session` cookie stays
first-party. Each project has a small `vercel.json` in its root directory.

## Environment variables

**orosi-api** (Neon is added from the Vercel Marketplace on this project; it sets `DATABASE_URL` + `DATABASE_URL_UNPOOLED`)

| Name | Value |
|---|---|
| `DATABASE_URL`, `DATABASE_URL_UNPOOLED` | set by the Neon integration |
| `JWT_SECRET` | long random string |
| `COOKIE_SECURE` | `true` |
| `DEMO_MODE` | `true` — lets the fixed OTP below work in a production build. **Never on a real deployment.** |
| `OTP_DEV_CODE` | `123456` |
| `SEED_DEMO` | `true` — production builds run `prisma migrate deploy`, then the idempotent Example Tower seed |

**orosi-panel**

| Name | Value |
|---|---|
| `API_ORIGIN` | `https://orosi-api.vercel.app` (so `/api` also works on the panel's own URL) |
| `NEXT_PUBLIC_DEMO` | `true` — demo role buttons and the code hint on sign-in |

**orosi** (landing)

| Name | Value |
|---|---|
| `PANEL_ORIGIN` | `https://orosi-panel.vercel.app` |
| `API_ORIGIN` | `https://orosi-api.vercel.app` |
| `NEXT_PUBLIC_SITE_URL` | optional; defaults to the project's production domain (`orosi-sandy.vercel.app`) |

Rewrites are compiled at build time: after changing `PANEL_ORIGIN` / `API_ORIGIN`, redeploy the landing.

## Build

- API: `pnpm run vercel-build` (`apps/api/scripts/vercel-build.sh`): `prisma generate` → on production only
  `prisma migrate deploy` (+ seed when `SEED_DEMO=true`) → `nest build`. Vercel's NestJS preset then wraps
  `src/main.ts` as one function on Fluid compute.
- Panel and landing: Next.js preset, pnpm workspace install from the repo root.

## Demo sign-in

Code `123456` for every seeded phone: owner `09120000001` (unit 1204) · manager `…0002` · accountant `…0003` ·
board `…0004/5/6` · admin `…0009`. The API accepts one code request per phone every 30 seconds.

## Known limits

- Vercel is often unreachable from Iranian IPs without a VPN; real residents need the self-hosted Docker stack.
- No SMS provider yet: without `DEMO_MODE` nobody can sign in on a production build.
- Preview deployments of the landing proxy to the **production** panel and API.

## Smoke test

`e2e/smoke.mjs` (Playwright) signs in as every role through the landing origin and, with `MUTATE=1`, approves the
pending expense, closes the open month and publishes it:

```sh
BASE=https://orosi-sandy.vercel.app node e2e/smoke.mjs
```
