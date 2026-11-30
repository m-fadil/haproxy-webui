#!/bin/sh
set -eu

mkdir -p /config /config/backups /var/run/haproxy

if [ ! -f /config/haproxy.cfg ]; then
  cp /app/defaults/haproxy.cfg /config/haproxy.cfg
fi

chown -R app:app /config
chown haproxy:haproxy /var/run/haproxy

exec su-exec app:haproxy /app/haproxy-webui
