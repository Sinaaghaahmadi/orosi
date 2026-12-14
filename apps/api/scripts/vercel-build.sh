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
pnpm exec nest build
