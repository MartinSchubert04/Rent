# Sources

Every site is read the way a person would: one page load to get its session, then the site's own
API (or its HTML) from there, one request at a time per site (`serial`), with a pause between them.
No accounts, no keys, no captcha solvers, no fingerprint tricks. If a site asks for a human check,
the search says so for that site and shows the others.

Each adapter lives in `src/server/sites/<site>.ts` with a pure parser tested against a real
trimmed response in `src/server/sites/fixtures/`.

| Site | How | What it gives | What it lacks |
|---|---|---|---|
| MercadoLibre | Plain HTTP (no challenge) | Search page in map view: price, rooms, m², coordinates, photos. Each listing page: expensas and address (cached 14 days) | Expensas only from the listing page: the first 60 results per barrio get it |
| Zonaprop | Headless Chrome (Cloudflare) | `POST /rplis-api/postings` from inside its page: price, expensas, coordinates, features, photos, sorted by price; a drawn zone as a polygon | Some listings without coordinates |
| Argenprop | Headless Chrome (AWS WAF) | The listing HTML (`orden-menorprecio`) fetched from inside its page and parsed with DOMParser; coordinates from each listing page (cached 14 days) | Only one exact room count per URL (a range asks for all and filters after) |

## MercadoLibre

- Search URL: `https://inmuebles.mercadolibre.com.ar/departamentos/alquiler/<rooms>capital-federal/<barrio>/_OrderId_PRICE_DisplayType_M`
  where `<rooms>` is `1-ambiente/`, `2-ambientes/`, `2-a-3-ambientes/` or `mas-de-3-ambientes/`.
  Only with a cochera: `_PARKING*LOTS_1-*` at the end (the cards don't say it).
- The results are JSON in the page: `"results":[{"id":"POLYCARD",...}]`, read with `jsonAt`
  (balanced JSON extraction). Coordinates are in `polycard.metadata.latitude/longitude`; some are
  approximate (a few land in the wrong barrio, which is why the map frames the 5–95 percentile).
- Listing page: `{"id":"Expensas","text":"330.000 ARS"}` and the `LOCATION_RE` block for the address.
  With a drawn zone, only the results whose coordinates fall inside it get their page opened.
- Capital barrio ids in `src/shared/places.ts` are MercadoLibre's slugs; every place carries its
  MercadoLibre path (`capital-federal/palermo`, `bsas-gba-norte/san-isidro/martinez`). A wrong slug
  returns no results, never other places' results.
- GBA places come from `https://api.mercadolibre.com/classified_locations/` (states → cities →
  neighborhoods, public, with approximate coordinates). `scripts/places.mjs` drops coordinates that
  fall inside Capital or more than ~30 km from their partido (gated communities placed by hand).

## Zonaprop

- Home page `https://www.zonaprop.com.ar/departamentos-alquiler.html` passes Cloudflare's automatic
  check in a few seconds in a plain headless Chrome.
- Place → location id with its autocomplete (cached 60 days); `V1-C-*` (Capital barrio or GBA
  partido) goes in `city`, `V1-D-*` (zone like Palermo Soho, or GBA locality like Martínez) in
  `zone`. The autocomplete is national, so a result only counts if its `labelSuggest` names the
  place's region ("CABA", the partido, or "GBA" for a partido): the same name, else one ending the
  same ("Villa Santa Rita" for Santa Rita); then the level breaks ties. If nothing matches it tries
  without "Villa" ("San Andrés"). Names Zonaprop calls differently are in `NAMES` (Pompeya;
  Barrancas de Belgrano goes as Belgrano). No match: the place is reported as missing.
- A drawn zone goes as `coordenates: "lat lng,lat lng,..."` (closed ring) with `city` and `zone`
  null, the same request Zonaprop's own map makes when you draw. MercadoLibre's GBA localities are
  not Zonaprop's, so this finds what Zonaprop has in the zone rather than what the names match.
- `POST /rplis-api/postings` with the body from `body()`, `sort: "low_price"`, 30 per page, up to
  10 pages (stops at `paging.totalPages`), 400 ms apart. A page that fails (Zonaprop answers 500
  now and then) is retried once after 2.5 s; if it fails again after the first page, the pages
  already read stay. Only with a cochera: `garages: "1"`.
- `expenses.amount` 0 means not published. Temporary rentals are detected by their text.

## Argenprop

- `https://www.argenprop.com/departamentos/alquiler/<slug>/<rooms>orden-menorprecio[?pagina-N]`,
  rooms `monoambiente/` or `N-ambientes/`. The slug mostly matches MercadoLibre's; exceptions are
  in `places.ts` (`boca`, `pompeya`, `villa-general-mitre`; Santa Rita has none). GBA localities use
  their own slug (`martinez`, `villa-ballester`), partidos `partido-de-<slug>`. Only with a cochera:
  `con-cochera/` before `orden-menorprecio`. A 404 means Argenprop doesn't have that place.
- Cards: `.listing__item`, price from `[data-moneda][data-precio]`, expensas from
  `.card__expenses`, features from `.card__main-features`. The first photo is in `src`, the rest in
  `data-src`.
- Coordinates: `data-latitude` / `data-longitude` (comma decimal) in each listing page.

## Places a site doesn't have

A place Zonaprop's autocomplete doesn't know, or an Argenprop slug that answers 404, is not an
error: the adapter throws `Unknown` and the search reports it in `SiteReport.missing` ("Argenprop no
tiene Villa Yapeyú"), while the other places of that site still count.

## Not listing sites

- **Outlines** (`src/server/outlines.ts`): GBA partidos and localities from Nominatim
  (`<name>, Partido de <partido>, Buenos Aires`, first `boundary` result with a polygon), one request
  per second, cached 60 days. Some ML localities have no OSM boundary (San Martín Centro, Villa
  Ballester): they just aren't outlined.
- **Stations and avenues** (`scripts/transit.mjs` → `src/server/transit.data.json`): Overpass,
  `railway=station|halt` and `highway=trunk|primary|secondary` with a name in the AMBA box. Overpass
  often fails (502, a mirror with its database down); the script retries on three servers.
- **Base map**: `https://tiles.openfreemap.org/planet` (OpenMapTiles schema) and its fonts.

## The headless Chrome

`src/server/browser.ts` launches Chrome as a plain process and talks the minimum of the DevTools
protocol (navigate, evaluate). Two things matter, both found the hard way:

- **Fixed debugging port.** With `--remote-debugging-port=0` Chrome marks itself as automated
  (`navigator.webdriver = true`) and both sites answer with a captcha. A free port is picked first
  and passed explicitly.
- **No puppeteer.** Launched or even attached by puppeteer, both sites blocked it.

The page is reloaded every 30 minutes; the browser closes after 10 minutes idle.

## When a site changes

1. Its test in `src/server/sites/sites.test.ts` fails, or the search shows that site with an error.
2. Look at what its page requests now: open it in Chrome with DevTools, or use a CDP script
   against a headless Chrome on a fixed port.
3. Update the adapter and replace the fixture with a new trimmed real response.
