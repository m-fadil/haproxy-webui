# syntax=docker/dockerfile:1

FROM node:24-alpine AS web
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html vite.config.ts tsconfig.json tsconfig.app.json tsconfig.node.json components.json ./
COPY public ./public
COPY src ./src
RUN npm run build:web

FROM golang:1.26-alpine AS api
WORKDIR /src
COPY go.mod ./
COPY cmd ./cmd
COPY internal ./internal
RUN CGO_ENABLED=0 go build -trimpath -ldflags='-s -w' -o /out/haproxy-webui ./cmd/webui

FROM haproxy:3.0-alpine
USER root
RUN apk add --no-cache su-exec \
    && addgroup -g 1000 app \
    && adduser -D -u 1000 -G app app

WORKDIR /app
COPY --from=api /out/haproxy-webui /app/haproxy-webui
COPY --from=web /src/dist /app/dist
COPY examples/haproxy.cfg /app/defaults/haproxy.cfg
COPY docker/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod 0755 /usr/local/bin/entrypoint.sh

ENV HOST=0.0.0.0 \
    PORT=9000 \
    WEB_DIR=/app/dist \
    HAPROXY_BIN=/usr/local/sbin/haproxy \
    HAPROXY_CONFIG=/config/haproxy.cfg \
    HAPROXY_MASTER_SOCKET=/var/run/haproxy/master.sock \
    HAPROXY_BACKUP_DIR=/config/backups \
    HAPROXY_RELOAD_TIMEOUT_MS=15000 \
    HAPROXY_VALIDATE_TIMEOUT_MS=10000

EXPOSE 9000
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
