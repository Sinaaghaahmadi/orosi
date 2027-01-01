# Orosi panel — Next.js standalone PWA at /app (context = repo root)
FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
WORKDIR /repo

FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc ./
COPY apps/panel/package.json apps/panel/
COPY packages/tokens/package.json packages/tokens/
RUN pnpm install --frozen-lockfile --filter panel...

FROM deps AS build
ARG NEXT_PUBLIC_API_URL=/api
ARG NEXT_PUBLIC_FINANCE_V2=false
ENV NEXT_PUBLIC_FINANCE_V2=$NEXT_PUBLIC_FINANCE_V2
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL NEXT_TELEMETRY_DISABLED=1
COPY apps/panel apps/panel
COPY packages packages
RUN pnpm --filter panel build

FROM node:22-alpine AS runner
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
RUN addgroup -S orosi && adduser -S orosi -G orosi
COPY --from=build --chown=orosi:orosi /repo/apps/panel/.next/standalone ./
COPY --from=build --chown=orosi:orosi /repo/apps/panel/.next/static ./apps/panel/.next/static
COPY --from=build --chown=orosi:orosi /repo/apps/panel/public ./apps/panel/public
USER orosi
EXPOSE 3000
CMD ["node", "apps/panel/server.js"]
