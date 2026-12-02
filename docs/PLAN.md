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

## Ideas

- Price per m² as a sort option.
- Expensas for the MercadoLibre listings beyond the first 60 per barrio.

## Discarded

- **FlareSolverr or stealth plugins** to get past challenges: Rent reads like a person, and if a
  site asks for a check, it says so.
- **puppeteer**: both protected sites blocked it (see `docs/sources.md`).
- **CARTO basemaps**: they now need an API key. OpenStreetMap's standard tiles are used instead,
  inverted in the dark themes.
- **Sale listings**: rent only, as asked.
