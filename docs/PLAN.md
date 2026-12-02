# Plan

## Done (v0.1.0)

- Search by barrios (up to 6), rooms, maximum total, minimum m²; temporary rentals and listings
  without expensas optional; sites can be turned off.
- MercadoLibre, Zonaprop and Argenprop, merged (same coordinates within ~40 m, same rent, same
  rooms), sorted by the monthly total.
- List + map, linked both ways; pins with the short total; dots for overlapping pins.
- Progress per site while searching (Server-Sent Events).
- Docker on the home server, only in the tailnet.

## Ideas

- Price per m² as a sort option.
- Watched searches with a notification when something cheaper appears (like Tramo's alerts).
- More barrios outside CABA (GBA norte): the three sites have them, `places.ts` doesn't yet.
- Expensas for the MercadoLibre listings beyond the first 60 per barrio.

## Discarded

- **FlareSolverr or stealth plugins** to get past challenges: Rent reads like a person, and if a
  site asks for a check, it says so.
- **puppeteer**: both protected sites blocked it (see `docs/sources.md`).
- **CARTO basemaps**: they now need an API key. OpenStreetMap's standard tiles are used instead,
  inverted in the dark themes.
- **Sale listings**: rent only, as asked.
