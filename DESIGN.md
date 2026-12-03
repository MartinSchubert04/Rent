# Design

Rent uses the same look as Tramo: Ethereon's Neovim palette (near-black, grays, one white for what
matters, JetBrains Mono), rounded cards, pills and chips. One theme, no selector. Colors live only
in `src/web/styles/themes.css`; components never hardcode colors. Scrollbars are thin (6 px) and
nearly transparent, brighter on hover. `--cheap`, `--mid` and `--pricey`
color the price thirds on the map.

## Layout

- **Desktop**: a 380–480 px panel on the left (search, summary, list) and the map filling the rest.
- **Phone** (≤ 820 px): the map on top (40 % of the height), the panel below.

## The list

Each row: photo (or a house icon), the **total per month** big, then the breakdown that adds up to
it (`Alquiler $ 450.000 + Expensas $ 40.000`; dollars shown with their peso value), a warning when
expensas are not published, rooms · bedrooms · baths · m², address · barrio, and one pill per site
it is listed on, plus "N publicaciones" when the same apartment was posted more than once. The
cheapest gets a "Más barato" pill. A selected row has the accent border.

Above the list, two chips choose the order: "Más baratos" or "Recomendados". With Recomendados a
short line says what is weighed, and each row shows its score (a green pill, 0–100, right of the
total) and up to three reasons in green ("+ A 2 cuadras del subte (Plaza Italia)").

## The map

- Pins show the same total as the row, short: `850k`, `1.2M`, `13k`.
- Border color by third of price within the current list. Overlapping pins become dots (filled
  with the same color); cheaper ones keep their label first; the selected one always does.
- The selected pin is filled with the accent color.
- Listings at the same point (~10 m) share a pin: the cheapest total plus a dim count (`750k ·3`);
  tapping it again selects the next one.
- Top left: "Dibujar zona". While drawing the map doesn't pan and a white pill says what to do; the
  zone stays drawn with a thin accent outline, with "Redibujar zona" and "Borrar zona".
- What was searched is highlighted: the drawn zone, or the outline of each chosen place, with an
  accent border and everything outside dimmed (`--map-mask`). Picking places before searching
  already frames and outlines them.
- The base map is vector (OpenFreeMap) with its own style (`src/web/lib/basemap.ts`, colors in the
  `--map-*` variables): near-black ground, no buildings or relief, light streets, wider and brighter
  avenues and highways, dashed rail lines, street names from zoom 15 (avenues from 13), barrio and
  locality names always in uppercase.

## Alerts

A side panel (full screen on the phone) from "Alertas" in the header or "Avisarme por WhatsApp"
under the results: each alert as a card with its schedule in words ("Todos los días a las 09:00 y
18:00"), next run, last result, an on/off switch and Probar ahora / Abrir / edit / delete.

## Text

Interface in Spanish (rioplatense, "vos": "Elegí", "Tocá"), literal and short. Money with a
non-breaking space between the sign and the number (`$ 1.077.000`, `USD 850`).
