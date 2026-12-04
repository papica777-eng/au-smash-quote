#!/bin/sh
set -e

echo "[AutoQuote AU] Starting Node 24 licensed platform on ${HOST:-0.0.0.0}:${PORT:-4323}..."
node /app/server/ebay-au-proxy.mjs &
SERVER_PID=$!

if [ -n "${CF_TUNNEL_TOKEN:-}" ]; then
  echo "[AutoQuote AU] Launching Cloudflare Tunnel for autoquote.digitalworldau.com..."
  cloudflared tunnel --no-autoupdate run --token "$CF_TUNNEL_TOKEN" &
  TUNNEL_PID=$!
fi

wait "$SERVER_PID"
