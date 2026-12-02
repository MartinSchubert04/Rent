# Rent

Find the cheapest apartment to rent in Buenos Aires. Pick one or more barrios, the number of rooms,
a maximum monthly total and the minimum m², and Rent reads MercadoLibre, Zonaprop and Argenprop,
merges the same apartment listed on several sites, and ranks everything by what you actually pay
each month: **rent + expensas + any other charge**.

- A list on the left with the photo, the total, and the breakdown that adds up to it
  ("Alquiler $ 850.000 + Expensas $ 227.000"), rooms, m², address and the sites it is listed on.
- A map on the right with one pin per listing showing its total ("850k", "1.2M"), its border
  colored by price third. Pins that would overlap become dots until you zoom in (the cheapest
  always keeps its label).
- Tapping a row flies the map to its pin; tapping a pin scrolls the list to its row.
- Filters (total, m², temporary rentals, listings without expensas) apply instantly, without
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
| Cache (SQLite): searches 20 min, listing details 14 days, dollar 6 h | `src/server/cache.ts` |
| Total, filters, merge, URL, breakdown, map geometry (shared by server and UI) | `src/shared/` |
| The interface (Svelte 5 + Leaflet) | `src/web/` |

Which site gives what and how each one is read: `docs/sources.md`.
