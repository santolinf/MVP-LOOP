# syntax=docker/dockerfile:1
FROM node:26-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates     && rm -rf /var/lib/apt/lists/*
# Node 25+ no longer bundles Corepack, so install it; it then provides the pnpm version pinned in package.json.
RUN npm install -g corepack && corepack enable
WORKDIR /repo

FROM base AS build
# React Router prerender requests http://localhost:<port>; force IPv4 so it matches the listener.
ENV NODE_OPTIONS=--dns-result-order=ipv4first
COPY . .
# The contractor app (apps/mobile) is not part of this image (.dockerignore), so install only what the API, web and
# admin need, plus the root project for turbo.
RUN pnpm install --frozen-lockfile --filter loop --filter "@loop/api..." --filter "@loop/web..." --filter "@loop/admin..."
# App install links are compiled into the web bundle, so they are build arguments, not runtime settings. Empty hides them.
ARG VITE_IOS_APP_URL
ARG VITE_ANDROID_APP_URL
RUN pnpm build
RUN pnpm --filter @loop/api deploy --prod /out
# deploy prunes prisma (devDependency), so carry the generated client across.
RUN pnpm --filter @loop/db exec prisma generate
RUN for src in /repo/node_modules/.pnpm/@prisma+client@*/node_modules/.prisma; do       dst=/out/node_modules/.pnpm/$(basename "$(dirname "$(dirname "$src")")")/node_modules/.prisma;       cp -r "$src" "$dst";     done

# One-shot migration job: needs the Prisma CLI, which the pruned runtime image lacks.
FROM build AS migrate
CMD ["pnpm", "--filter", "@loop/db", "migrate:deploy"]

FROM node:26-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates     && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production APP_ROLE=all PORT=3000
WORKDIR /app
COPY --from=build /out ./
COPY --from=build /repo/apps/web/build/client ./web
COPY --from=build /repo/apps/admin/dist ./admin
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
