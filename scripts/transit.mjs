// Genera src/server/transit.data.json: las estaciones de subte, premetro y tren del AMBA y por donde
// pasan las avenidas (calles trunk/primary/secondary con nombre), de OpenStreetMap por Overpass.
// Sirve para los recomendados: a cuanto queda cada aviso del subte o del tren y de una avenida
// (src/server/nearby.ts). Las avenidas se guardan como celdas de una grilla de ~80 m que tocan, no
// como lineas: alcanza para medir cuadras y pesa poco. Correr con `npm run transit`.
import { writeFileSync } from "node:fs";

/** Overpass falla seguido (502, base caida): se prueba en tres servidores, unas veces. */
const OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];
const AGENT = "Rent/1.0 (buscador de alquileres en un servidor casero)";
const OUT = new URL("../src/server/transit.data.json", import.meta.url);
/** El AMBA: sur, oeste, norte, este. */
const BOX = [-35.0, -58.95, -34.25, -58.15];
/** Lado de la celda de las avenidas, en grados (~89 m de norte a sur, ~73 m de este a oeste). */
const CELL = 0.0008;

async function overpass(q) {
  let last = null;
  for (let i = 0; i < 6; i++) {
    const url = OVERPASS[i % OVERPASS.length];
    try {
      const r = await fetch(url, { method: "POST", headers: { "user-agent": AGENT, "content-type": "application/x-www-form-urlencoded" }, body: `data=${encodeURIComponent(q)}` });
      const text = r.ok ? await r.text() : "";
      if (text.startsWith("{")) return JSON.parse(text).elements;
      last = new Error(`${url} respondió ${r.status}${text ? " (no JSON)" : ""}`);
    } catch (e) {
      last = e;
    }
    await new Promise((ok) => setTimeout(ok, 20_000));
  }
  throw last;
}

const box = BOX.join(",");
const stations = await overpass(`[out:json][timeout:120];(node["railway"="station"](${box});node["railway"="halt"](${box}););out;`);
const kind = (t) => (t.station === "subway" || t.subway === "yes" ? "subte" : t.station === "light_rail" ? "premetro" : "tren");
const seen = new Set();
const list = [];
for (const e of stations) {
  if (!e.tags?.name) continue;
  const row = [e.tags.name, kind(e.tags), Number(e.lat.toFixed(5)), Number(e.lon.toFixed(5))];
  const key = `${row[0]}|${row[1]}|${row[2].toFixed(3)}|${row[3].toFixed(3)}`;
  if (seen.has(key)) continue;
  seen.add(key);
  list.push(row);
}

const ways = await overpass(`[out:json][timeout:180];way["highway"~"^(trunk|primary|secondary)$"]["name"](${box});out geom;`);
const cols = Math.ceil((BOX[3] - BOX[1]) / CELL) + 1;
const cells = new Set();
for (const w of ways) {
  const g = w.geometry;
  for (let i = 1; i < g.length; i++) {
    const a = g[i - 1];
    const b = g[i];
    const steps = Math.max(1, Math.ceil(Math.hypot((a.lat - b.lat) * 111_000, (a.lon - b.lon) * 92_000) / 40));
    for (let s = 0; s <= steps; s++) {
      const lat = a.lat + ((b.lat - a.lat) * s) / steps;
      const lng = a.lon + ((b.lon - a.lon) * s) / steps;
      const row = Math.floor((lat - BOX[0]) / CELL);
      const col = Math.floor((lng - BOX[1]) / CELL);
      if (row >= 0 && col >= 0 && col < cols && lat <= BOX[2]) cells.add(row * cols + col);
    }
  }
}

const data = { stations: list, avenues: { south: BOX[0], west: BOX[1], cell: CELL, cols, cells: [...cells].sort((x, y) => x - y) } };
writeFileSync(OUT, JSON.stringify(data));
const by = list.reduce((m, s) => ({ ...m, [s[1]]: (m[s[1]] ?? 0) + 1 }), {});
console.log(list.length, "estaciones", JSON.stringify(by), "·", cells.size, "celdas de avenida");
