# Plan

## Done (v0.1.0)

- Search by barrios (up to 6), rooms, maximum total, minimum m²; temporary rentals and listings
  without expensas optional; sites can be turned off.
- MercadoLibre, Zonaprop and Argenprop, merged (same coordinates within ~40 m, same rent, same
  rooms), sorted by the monthly total.
- List + map, linked both ways; pins with the short total; dots for overlapping pins.
- Progress per site while searching (Server-Sent Events).
- Docker on the home server, only in the tailnet.

## Done (v0.2.0)

- Draw a zone on the map; search the places it touches and keep what's inside.
- GBA partidos and localities (1098, from MercadoLibre's public locations API) next to Capital.
- Results per site as they arrive (SSE "partial").
- WhatsApp alerts on a schedule (every N hours or at given times and days) through the server's
  WAHA: the cheapest or only the new listings.
- One theme (no selector); thin transparent scrollbars.

## Done (v0.3.0)

- "Solo con cochera", asked to each site (none of the three says it reliably in its list).
- Listings at the same address share one pin with their count; the site pills count what's shown.
- Places a site doesn't have are a note, not an error.

## Done (v0.3.1)

- Repeated postings merge into one row, also within the same site: same rent (and expensas when
  both say), same place (~40 m, or the same street and number within ~3 km) and same m² (rooms only
  when m² is missing, since sites count rooms differently).

## Done (v0.4.0)

- Zonaprop: a drawn zone is asked as a polygon (`coordenates`), not through MercadoLibre's
  localities, and up to 10 pages (300) per place or zone instead of 3. A place's Zonaprop location
  must be in its region (CABA, its partido or GBA): "Nueva Pompeya" no longer lands in Mar del Plata
  nor "Santa Rita" in San Vicente.
- The searched places or zone highlighted on the map (outside dimmed).
- Vector base map with its own style: streets and barrios readable, no buildings.
- Recomendados: a 0–100 score (price, price per m², size, place) with reasons; alerts can use it.
- The server's Chrome starts on Windows too (absolute profile path).

## Done (v0.4.1)

- A drawn zone is never refused for touching too many places: its places are ordered by how much
  of the zone they cover, MercadoLibre and Argenprop search the 12 that cover most (hand-picked
  places stay at 8), Zonaprop the whole polygon. MercadoLibre only opens listings inside the zone.

## Done (v0.5.0)

- Minimum monthly total and maximum m² filters, next to the maximum total and minimum m² (a
  listing without m² passes the maximum: it isn't known to exceed it).
- Zonaprop retries a page that fails (it answers 500 now and then), keeps the pages it already got
  and pauses between pages. Site errors no longer read "Zonaprop: Error: Zonaprop respondió 500".

## Ideas

- Price per m² as a sort option.
- Expensas for the MercadoLibre listings beyond the first 60 per barrio.

## Discarded

- **FlareSolverr or stealth plugins** to get past challenges: Rent reads like a person, and if a
  site asks for a check, it says so.
- **puppeteer**: both protected sites blocked it (see `docs/sources.md`).
- **CARTO basemaps**: they now need an API key. Stadia's need one off localhost too.
- **OpenStreetMap's standard tiles, inverted** (until v0.3): buildings read as relief and streets
  were hard to tell apart. Replaced by OpenFreeMap's vector tiles with a style of our own.
- **Polygon search on MercadoLibre and Argenprop**: not done yet; they still go place by place and
  the zone filters after.
- **Sale listings**: rent only, as asked.
