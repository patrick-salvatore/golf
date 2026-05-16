# --- Stage 1: Build ---
FROM node:20-alpine AS builder

WORKDIR /app

# Install pnpm@9 directly via npm — bypasses corepack which may be cached
# at v11 (requires Node 22) in Fly's build environment.
# pnpm@9 works with Node 20 and has no blocked-build-scripts restriction.
RUN npm install -g pnpm@9.15.9

# Copy package.json only — monorepo lockfile is not available in this context
COPY package.json ./

RUN pnpm install

COPY . .

RUN pnpm run build

# --- Stage 2: Serve ---
FROM nginx:alpine

RUN apk add --no-cache gettext

WORKDIR /usr/share/nginx/html

RUN rm -rf ./*

COPY --from=builder /app/dist .

COPY nginx.conf.template /etc/nginx/nginx.conf.template

EXPOSE 8080

CMD ["/bin/sh", "-c", "envsubst '$API_URL' < /etc/nginx/nginx.conf.template > /etc/nginx/conf.d/default.conf && nginx -g 'daemon off;'"]
