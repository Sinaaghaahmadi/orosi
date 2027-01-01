#!/bin/sh
# Vercel build for the API project (see VERCEL.md at the repo root).
set -e
pnpm exec prisma generate
# Never start a production migration if compilation fails.
pnpm exec nest build
if [ "$VERCEL_ENV" = "production" ]; then
  # forward-only, hand-written migrations (incl. the append-only triggers)
  pnpm exec prisma migrate deploy
fi
if [ "$VERCEL_ENV" = "preview" ] && [ "$OROSI_LAB" = "yes" ]; then
  node scripts/lab.mjs
elif [ "$VERCEL_ENV" = "preview" ] && [ "$PLATFORM_QA" = "isolated" ]; then
  node scripts/qa-console.mjs
  node scripts/qa-db.mjs
  pnpm exec tsx scripts/qa-smoke.ts
fi
