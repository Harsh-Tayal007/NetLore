FROM node:22.24.0-bookworm-slim AS dependencies
WORKDIR /srv/netlore
RUN npm install --global --no-audit --no-fund npm@11.6.1
COPY package.json package-lock.json ./
RUN npm ci

FROM dependencies AS build
ARG APP_ORIGIN
ENV NEXT_TELEMETRY_DISABLED=1
COPY . .
RUN test -n "$APP_ORIGIN" && \
    BETTER_AUTH_URL="$APP_ORIGIN" APP_ORIGIN="$APP_ORIGIN" \
    BETTER_AUTH_SECRET="$(node -p "require('node:crypto').randomBytes(32).toString('base64url')")" \
    DATABASE_URL="postgresql://netlore_runtime@127.0.0.1:1/netlore_build" \
    npm run build:production

FROM dependencies AS operations
ENV NODE_ENV=production
COPY --chown=node:node . .
USER node
CMD ["node", "--import", "tsx", "worker/main.ts"]

FROM node:22.24.0-bookworm-slim AS web
WORKDIR /srv/netlore
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
RUN apt-get update && apt-get install -y --no-install-recommends fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
COPY --from=build --chown=node:node /srv/netlore/package*.json /srv/netlore/next.config.ts /srv/netlore/tsconfig*.json ./
COPY --from=build --chown=node:node /srv/netlore/node_modules ./node_modules
COPY --from=build --chown=node:node /srv/netlore/.next ./.next
COPY --from=build --chown=node:node /srv/netlore/public ./public
USER node
EXPOSE 3000
CMD ["node", "node_modules/next/dist/bin/next", "start", "--hostname", "0.0.0.0"]
