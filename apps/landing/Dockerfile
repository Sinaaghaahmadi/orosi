# Orosi landing — Next.js standalone (context = repo root)
FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
WORKDIR /repo

FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc ./
COPY apps/landing/package.json apps/landing/
COPY packages/tokens/package.json packages/tokens/
RUN pnpm install --frozen-lockfile --filter landing...

FROM deps AS build
ARG NEXT_PUBLIC_SITE_URL=http://localhost
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL NEXT_TELEMETRY_DISABLED=1
COPY apps/landing apps/landing
COPY packages packages
RUN pnpm --filter landing build

FROM node:22-alpine AS runner
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
RUN addgroup -S orosi && adduser -S orosi -G orosi
COPY --from=build --chown=orosi:orosi /repo/apps/landing/.next/standalone ./
COPY --from=build --chown=orosi:orosi /repo/apps/landing/.next/static ./apps/landing/.next/static
COPY --from=build --chown=orosi:orosi /repo/apps/landing/public ./apps/landing/public
USER orosi
EXPOSE 3000
CMD ["node", "apps/landing/server.js"]
