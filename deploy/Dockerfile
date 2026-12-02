# syntax=docker/dockerfile:1
# Imagen de Rent en dos etapas: la interfaz se compila con Vite y el servidor corre el TypeScript
# directo con Node (sin dependencias en tiempo de ejecucion), junto a Chromium para los sitios que
# solo responden a un navegador (Zonaprop, Argenprop).
# Contexto = raiz del repo:  docker build -f deploy/Dockerfile .

# ---------- 1. interfaz ----------
FROM node:24-bookworm-slim AS web
WORKDIR /repo
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json vite.config.ts svelte.config.js ./
COPY public public
COPY src src
RUN npm run build

# ---------- 2. runtime ----------
FROM node:24-bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends chromium fonts-liberation tini ca-certificates \
 && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production \
    RENT_BIND=0.0.0.0:7720 \
    RENT_DATA=/data \
    CHROME_PATH=/usr/bin/chromium \
    TZ=America/Argentina/Buenos_Aires
WORKDIR /app
COPY package.json ./
COPY src/server src/server
COPY src/shared src/shared
COPY --from=web /repo/dist dist
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 7720
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "--disable-warning=ExperimentalWarning", "src/server/main.ts"]
