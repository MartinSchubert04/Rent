# Rent

Find the cheapest apartment to rent in Buenos Aires. Pick up to 8 places (Capital barrios, or GBA
partidos and localities like Martínez or San Martín) or draw a zone on the map, the number of rooms,
only with a cochera or not, a minimum and maximum monthly total (the minimum leaves out what is cheap
for a reason) and a minimum and maximum m², and Rent reads MercadoLibre, Zonaprop and Argenprop,
merges the same apartment listed several times (on several sites, or more than once on one), and ranks everything by what you actually pay
each month: **rent + expensas + any other charge**.

- A list on the left with the photo, the total, and the breakdown that adds up to it
  ("Alquiler $ 850.000 + Expensas $ 227.000"), rooms, m², address and the sites it is listed on.
- A map on the right with one pin per listing showing its total ("850k", "1.2M"), its border
  colored by price third. Pins that would overlap become dots until you zoom in (the cheapest
  always keeps its label).
- Tapping a row flies the map to its pin; tapping a pin scrolls the list to its row. Listings at the
  same address share a pin that says how many they are ("750k ·3"); tapping it again moves to the
  next one.
- **Draw a zone** on the map with a finger or the mouse (like Zonaprop): Zonaprop is asked for the
  polygon itself (as its own map does), the other sites for the barrios and localities it touches
  (the 12 it covers most, since they go place by place), and only the listings inside it stay.
- What was searched stays highlighted on the map: the drawn zone, or the outline of each chosen
  barrio or locality, with everything outside dimmed. The base map is drawn for reading streets
  and barrios: no buildings, avenues brighter and wider, barrio names always visible.
- **Recomendados** ("bueno, bonito, barato"): besides the cheapest first, the list can rank by a
  0–100 score that weighs the total, the price per m², the size and the place (a subte or train
  station nearby, an avenue a few blocks away, Capital over GBA, how sought-after the barrio is)
  against the rest of the same search, with the reasons on each row. Alerts follow the same order.
- Results show up as each site answers (Zonaprop usually first); no need to wait for all of them.
- **WhatsApp alerts**: save a search with a schedule (every N hours, or at given times on given
  days, like a cron). The server runs it and sends you the cheapest listings, or only the new ones,
  with the total, breakdown and link, through the server's WAHA.
- Filters (total from–to, m² from–to, temporary rentals, listings without expensas) apply instantly, without
  asking the sites again. The whole search lives in the URL, so it can be bookmarked or shared.
- Prices in dollars are converted at the dólar MEP (dolarapi.com), and the list shows both.

Rent runs on the home server and is only reachable inside the tailnet:
`http://mrtn-server:7720` or `https://mrtn-server.<tailnet>.ts.net:7721`.

## Running it

Node 22.18 or newer (the server runs its TypeScript directly) and Google Chrome (or Chromium,
`CHROME_PATH`) for Zonaprop and Argenprop.

```powershell
npm install
npm run server   # the API on 127.0.0.1:7720 (data in ./data: cache and the browser profile)
npm run dev      # the interface on 127.0.0.1:5174, /api proxied to the server
```

```powershell
npm run check    # svelte-check
npm test         # vitest, no network (parsers against real trimmed responses)
npm run build    # the interface in dist/, served by the server in production
```

Deploying: `deploy/README.md`.

## How it works

| Piece | File |
|---|---|
| The search: sites in parallel, barrios one after the other, dollar rate, merge, sort | `src/server/search.ts` |
| One adapter per site (URLs, fields, a pure parser tested against `fixtures/`) | `src/server/sites/` |
| The headless Chrome for the sites behind Cloudflare / AWS WAF | `src/server/browser.ts` |
| Alerts: storage, the every-minute scheduler, sending through WAHA | `src/server/watches.ts`, `src/server/whatsapp.ts`, `src/shared/alerts.ts` |
| Places: Capital barrios by hand, GBA generated (`npm run places`), barrio outlines (`npm run barrios`) | `src/shared/places.ts`, `scripts/` |
| Outlines of the chosen places (Capital from the city's data, GBA from OpenStreetMap, cached 60 days) | `src/server/outlines.ts` |
| Recomendados: what each listing has nearby (stations and avenues from OpenStreetMap, `npm run transit`) and the score | `src/server/nearby.ts`, `src/shared/score.ts` |
| The base map style (OpenFreeMap vector tiles, no key) | `src/web/lib/basemap.ts` |
| Cache (SQLite): searches 20 min, listing details 14 days, dollar 6 h | `src/server/cache.ts` |
| Total, filters, merge, URL, breakdown, map geometry (shared by server and UI) | `src/shared/` |
| The interface (Svelte 5 + Leaflet + MapLibre for the base map) | `src/web/` |

Which site gives what and how each one is read: `docs/sources.md`.
