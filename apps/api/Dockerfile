# Orosi API — multi-stage build (context = repo root)
FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
WORKDIR /repo

FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc ./
COPY apps/api/package.json apps/api/
COPY packages/tokens/package.json packages/tokens/
RUN pnpm install --frozen-lockfile --filter api...

FROM deps AS build
COPY apps/api apps/api
COPY packages packages
RUN pnpm --filter api prisma:generate && pnpm --filter api build

FROM base AS runner
ENV NODE_ENV=production
COPY --from=build /repo/node_modules ./node_modules
COPY --from=build /repo/apps/api/node_modules ./apps/api/node_modules
COPY --from=build /repo/apps/api/dist ./apps/api/dist
COPY --from=build /repo/apps/api/src/generated ./apps/api/src/generated
COPY apps/api/package.json apps/api/prisma.config.ts ./apps/api/
COPY apps/api/prisma ./apps/api/prisma
WORKDIR /repo/apps/api
RUN addgroup -S orosi && adduser -S orosi -G orosi && chown -R orosi:orosi /repo/apps/api
USER orosi
EXPOSE 3001
CMD ["node", "dist/main.js"]
