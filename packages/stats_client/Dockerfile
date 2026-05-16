# --- Stage 1: Build ---
FROM node:20-alpine AS builder

WORKDIR /app

# Enable pnpm via corepack (same pattern as games_client)
RUN corepack enable && corepack prepare pnpm@latest --activate

# pnpm-lock.yaml lives in the package directory, not only the monorepo root
COPY package.json pnpm-lock.yaml ./

RUN pnpm install --frozen-lockfile

COPY . .

RUN pnpm run build

# --- Stage 2: Serve ---
FROM nginx:alpine

# gettext provides envsubst for runtime variable substitution
RUN apk add --no-cache gettext

WORKDIR /usr/share/nginx/html

RUN rm -rf ./*

COPY --from=builder /app/dist .

COPY nginx.conf.template /etc/nginx/nginx.conf.template

EXPOSE 8080

# Substitute only $API_URL — the $ prefix prevents nginx's own $variables
# (like $uri, $host) from being clobbered by envsubst.
CMD ["/bin/sh", "-c", "envsubst '$API_URL' < /etc/nginx/nginx.conf.template > /etc/nginx/conf.d/default.conf && nginx -g 'daemon off;'"]
