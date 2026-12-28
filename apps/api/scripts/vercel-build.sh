#!/bin/sh
# Vercel build for the API project (see VERCEL.md at the repo root).
set -e
pnpm exec prisma generate
if [ "$VERCEL_ENV" = "production" ]; then
  # forward-only, hand-written migrations (incl. the append-only triggers)
  pnpm exec prisma migrate deploy
  if [ "$SEED_DEMO" = "true" ]; then
    # idempotent: skips when Example Tower already exists
    pnpm exec tsx prisma/seed.ts
    # the four sample buildings for testing (demo-… slugs, 0999 phones); idempotent per building
    pnpm exec tsx prisma/seed-samples.ts
  fi
fi
if [ "$VERCEL_ENV" = "preview" ] && [ "$PLATFORM_QA" = "isolated" ]; then
  node scripts/qa-console.mjs
  pnpm exec prisma db push
  pnpm exec tsx prisma/seed.ts
  pnpm exec tsx prisma/seed-samples.ts
  pnpm exec tsx scripts/qa-smoke.ts
fi
pnpm exec nest build
