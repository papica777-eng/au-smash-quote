FROM node:24-slim

WORKDIR /app

# Install curl + official cloudflared binary for 24/7 autoquote.digitalworldau.com tunnel ingress
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates \
  && curl -fsSL https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 -o /usr/local/bin/cloudflared \
  && chmod +x /usr/local/bin/cloudflared \
  && rm -rf /var/lib/apt/lists/*

# Copy built static Astro + Svelte 5 + Rust/Wasm frontend and zero-dependency Node 24 server
COPY dist/ ./dist/
COPY server/ ./server/
COPY package.json ./package.json

RUN chmod +x ./server/entrypoint.sh && mkdir -p /data

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=4323
ENV AUTOQUOTE_DATA_DIR=/data
ENV AUTOQUOTE_DB_PATH=/data/au_parts_master.sqlite
ENV AUTOQUOTE_SEED_DB_PATH=/app/server/seed/au_parts_master.sqlite

EXPOSE 4323

ENTRYPOINT ["./server/entrypoint.sh"]
