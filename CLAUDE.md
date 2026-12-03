# CLAUDE.md

Rent: a web app to find the cheapest apartment to rent in Buenos Aires. Pick barrios or GBA
localities (or draw a zone on the map), rooms, a maximum monthly total and minimum m²; it reads
MercadoLibre, Zonaprop and Argenprop (showing each site's results as they arrive), merges the
same apartment listed on several sites and ranks by the monthly total (rent + expensas + other
charges). A list with photos and the breakdown of each total, next to a Leaflet map whose pins show
the short total ("850k", "1.2M"); tapping one moves the other. Saved searches run on a schedule
and send the cheapest or new listings by WhatsApp (the server's WAHA). Node server (TypeScript run
directly, `node:sqlite` cache, headless Chrome for the protected sites) + Svelte 5 interface, in
Docker on the home server, only in the tailnet.

## Where each decision lives

| Question | File |
|---|---|
| What the app does and how to run it | `README.md` |
| What's done, ideas, discarded alternatives | `docs/PLAN.md` |
| Which site gives what, how each is read, how to fix one that changed | `docs/sources.md` |
| How the interface should look | `DESIGN.md` |
| Deploying on the server | `deploy/README.md` |
| What each module does | header comment of each file |

## Commands

```powershell
npm run server   # API on 127.0.0.1:7720 (RENT_DATA=data: cache + Chrome profile)
npm run dev      # interface on 127.0.0.1:5174, /api proxied to the server
npm run check    # svelte-check
npm test         # vitest (src/**/*.test.ts), no network
npm run build    # interface in dist/
npm run places   # regenerate src/shared/places.data.json (GBA, from MercadoLibre's locations API)
npm run barrios  # regenerate src/shared/barrios.data.json (Capital barrio outlines, open data)
npm run transit  # regenerate src/server/transit.data.json (stations and avenues, OpenStreetMap)
```

Before calling a change done: `npm run check` with no errors or warnings, `npm test` and
`npm run build` pass. A layout change gets a look in headless Chrome against `npm run dev`
(desktop 1366×860 and phone 412×915).

## Versions: commit, tag and push

Every finished fix or feature gets published without waiting to be asked: bump the version in
`package.json` (and the `rent` entry in `package-lock.json`), commit `vX.Y.Z: <summary>` with one
line per change in Spanish in the body, tag `vX.Y.Z`, push `main` and the tag, then deploy on the
server (`~/Projects/Rent/deploy/deploy.sh`, through the `ethereon` MCP). Patch for fixes, minor for
something new, major only after asking. Docs-only changes: commit and push, no tag. No
`Co-Authored-By` trailer.

## Structure

```
src/shared/          logic used by server and interface (tested): types, places (Capital + GBA,
                     each site's slug, which places a drawn zone touches), query (defaults, URL,
                     normalize), money (total, formats, short), filters (merge, filters, zone),
                     describe (breakdown, specs, thirds), geo (pin declutter, framing, polygons),
                     alerts (schedule, next run, what to send, the message), score (recomendados)
src/server/          main.ts (HTTP + SSE + alerts API + static), search.ts (orchestrator, partial
                     results), browser.ts (headless Chrome over DevTools), cache.ts (SQLite),
                     watches.ts (alerts + scheduler), whatsapp.ts (WAHA), fx.ts (dólar MEP), net.ts,
                     outlines.ts (place outlines), nearby.ts (stations, avenues, Capital)
src/server/sites/    one adapter per site + fixtures/ (real trimmed responses) + sites.test.ts
src/web/             App.svelte, components/ (AreaPicker, SearchForm, MoneyField, ListingRow,
                     MapView with zone drawing, AlertsPanel, AlertForm), lib/ (state: query, run,
                     selection, drawing; alerts; basemap style; outlines), styles/
scripts/             places.mjs, barrios.mjs and transit.mjs (generate the place and transit data)
deploy/              Dockerfile, docker-compose.yml, deploy.sh (pull, build, health, tailscale serve)
```

## Project rules

- **One adapter per site.** URLs, fields and patterns of a site live only in its file in `sites/`,
  with a pure parser tested against a trimmed real response in `fixtures/`.
- **Read like a person.** One page load per site, then its own API from inside it; one request at a
  time per site. No captcha solvers, no FlareSolverr, no stealth plugins or fingerprint spoofing:
  if a site asks for a check, the search reports it.
- **The total is what you pay per month**: rent + expensas + extras, in pesos. The list always
  shows the breakdown; dollars are converted at the dólar MEP and labeled. A listing without
  expensas is marked, never guessed.
- **Filters don't refetch.** Only barrios, rooms and sites go to the sites; the rest is
  `applyFilters()`.
- **Old data keeps loading**: a new query field gets a default in `normalize()`.
- **Colors only through variables** in `src/web/styles/themes.css` (one theme, Ethereon's Neovim).
- **No secrets in the repo.** The WAHA key lives in `deploy/.env` on the server (made by
  `deploy.sh` from WAHA's own `.env`); WhatsApp goes to the session's own number, no phone stored.
- **Clean code**: logic in `src/shared/` (no DOM), components render. No dead or commented code.
- **Every file starts with a comment** saying what it does and why, in Spanish.
- Docs in English; code comments and commit bodies in Spanish; interface text in Spanish
  (rioplatense, "vos"), literal.
- **Only in the tailnet.** The container publishes `127.0.0.1:7720`; `tailscale serve` exposes it.
  Dev servers bind to 127.0.0.1.
