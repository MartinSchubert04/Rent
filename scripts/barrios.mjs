// Genera src/shared/barrios.data.json: el contorno de cada barrio de CABA (datos abiertos del
// Gobierno de la Ciudad), simplificado a ~25 m y con 5 decimales, con el id de places.ts. Sirve
// para saber que barrios toca una zona dibujada en el mapa. Correr con `npm run barrios`.
import { writeFileSync } from "node:fs";
import { simplify } from "../src/shared/geo.ts";

const URL = "https://cdn.buenosaires.gob.ar/datosabiertos/datasets/ministerio-de-educacion/barrios/barrios.geojson";
const OUT = new globalThis.URL("../src/shared/barrios.data.json", import.meta.url);
/** Tolerancia de la simplificacion, en grados (~25 m). */
const TOL = 0.00025;

// Nombres oficiales que no coinciden con el id de places.ts al pasarlos a slug.
const ALIAS = { "villa-santa-rita": "santa-rita", "villa-general-mitre": "villa-gral-mitre", "la-paternal": "paternal" };

const slug = (s) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\./g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const g = await (await fetch(URL)).json();
const out = {};
for (const f of g.features) {
  const id = ALIAS[slug(f.properties.nombre)] ?? slug(f.properties.nombre);
  const rings = f.geometry.type === "Polygon" ? [f.geometry.coordinates[0]] : f.geometry.coordinates.map((p) => p[0]);
  // El anillo mas grande (los barrios con islas o partes sueltas quedan con su parte principal).
  const ring = rings.sort((x, y) => y.length - x.length)[0];
  const pts = simplify(ring.map(([lng, lat]) => [lat, lng]), TOL);
  out[id] = pts.map(([lat, lng]) => [Number(lat.toFixed(5)), Number(lng.toFixed(5))]);
}
writeFileSync(OUT, JSON.stringify(out));
console.log(Object.keys(out).length, "barrios,", Object.values(out).reduce((s, r) => s + r.length, 0), "puntos");
console.log(Object.keys(out).join(" "));
