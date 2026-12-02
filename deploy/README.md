# Deploy

Rent runs on the home server (MRTN-SERVER) in Docker, published only on `127.0.0.1:7720` and
exposed to the tailnet with `tailscale serve`:

- `http://mrtn-server:7720` (TCP, the short address)
- `https://mrtn-server.<tailnet>.ts.net:7721`

## First time

```bash
git clone https://github.com/MartinSchubert04/Rent.git ~/Projects/Rent
~/Projects/Rent/deploy/deploy.sh
```

## Updating

```bash
~/Projects/Rent/deploy/deploy.sh
```

It pulls, rebuilds the image, waits for the healthcheck and makes sure `tailscale serve` is set.

## WhatsApp alerts

The container joins WAHA's Docker network (`n8n_net`, override with `WAHA_NETWORK`) and talks to
`http://waha:3000`. `deploy.sh` creates `deploy/.env` with `WAHA_API_KEY` copied from
`~/Projects/docker-images/waha/.env` (override with `WAHA_DIR`) the first time; it is never in the
repo. Messages go to the WAHA session's own number (`WAHA_SESSION`, default `Martin`).

## What is where

- `deploy/data/cache.db`: SQLite cache (searches 20 min, listing details 14 days, dollar 6 h,
  Zonaprop location ids 60 days) and the alerts (table `watches`). Deleting it deletes the alerts.
- `deploy/data/chrome/`: the headless Chromium profile (site cookies). Safe to delete; the next
  search opens the sites again.
- Logs: `docker compose -f deploy/docker-compose.yml logs -f`.

The image is `node:24-bookworm-slim` + Debian's `chromium`. Memory is capped at 1.5 GB; Chromium
closes itself after 10 minutes without searches.
