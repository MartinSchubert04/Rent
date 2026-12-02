# Design

Rent uses the same look as Tramo: Ethereon's Neovim palette (near-black, grays, one white for what
matters, JetBrains Mono), rounded cards, pills and chips. Themes live only in
`src/web/styles/themes.css`; components never hardcode colors. `--cheap`, `--mid` and `--pricey`
color the price thirds on the map.

## Layout

- **Desktop**: a 380–480 px panel on the left (search, summary, list) and the map filling the rest.
- **Phone** (≤ 820 px): the map on top (40 % of the height), the panel below.

## The list

Each row: photo (or a house icon), the **total per month** big, then the breakdown that adds up to
it (`Alquiler $ 450.000 + Expensas $ 40.000`; dollars shown with their peso value), a warning when
expensas are not published, rooms · bedrooms · baths · m², address · barrio, and one pill per site
it is listed on. The cheapest gets a "Más barato" pill. A selected row has the accent border.

## The map

- Pins show the same total as the row, short: `850k`, `1.2M`, `13k`.
- Border color by third of price within the current list. Overlapping pins become dots (filled
  with the same color); cheaper ones keep their label first; the selected one always does.
- The selected pin is filled with the accent color.

## Text

Interface in Spanish (rioplatense, "vos": "Elegí", "Tocá"), literal and short. Money with a
non-breaking space between the sign and the number (`$ 1.077.000`, `USD 850`).
