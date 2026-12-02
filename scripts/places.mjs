// Genera src/shared/places.data.json: los partidos y localidades del Gran Buenos Aires (norte, oeste
// y sur) con el nombre que usa cada sitio, sacados de la API publica de ubicaciones de MercadoLibre
// (provincia → partido → localidad, con coordenadas aproximadas). Los barrios de Capital estan a
// mano en places.ts. Correr con `npm run places` (unos 1100 pedidos, de a 4).
//
// Cada sitio nombra igual, pasado a slug: MercadoLibre /bsas-gba-norte/san-isidro/martinez/,
// Argenprop /martinez (y /partido-de-san-isidro para el partido); Zonaprop se resuelve por nombre.
import { readFileSync, writeFileSync } from "node:fs";
import { inside } from "../src/shared/geo.ts";

const API = "https://api.mercadolibre.com/classified_locations";
const OUT = new URL("../src/shared/places.data.json", import.meta.url);
const STATES = ["TUxBUEdSQWU4ZDkz", "TUxBUEdSQWVmNTVm", "TUxBUEdSQXJlMDNm"];
/** Lo mas lejos (en grados, ~30 km) que puede estar una localidad del centro de su partido. */
const FAR = 0.3;
const CABA = Object.values(JSON.parse(readFileSync(new URL("../src/shared/barrios.data.json", import.meta.url), "utf8")));

const slug = (s) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\./g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const get = async (path) => {
  for (let i = 0; ; i++) {
    const r = await fetch(`${API}/${path}`);
    if (r.ok) return r.json();
    if (i === 3) throw new Error(`${path}: ${r.status}`);
    await new Promise((ok) => setTimeout(ok, 1000 * (i + 1)));
  }
};

async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

const geo = (x) => {
  const l = x.geo_information?.location;
  return l ? [Number(l.latitude.toFixed(4)), Number(l.longitude.toFixed(4))] : [null, null];
};

/**
 * Las coordenadas de una localidad solo si son creibles: algunas de MercadoLibre caen en Capital o
 * lejos de su partido (barrios cerrados con un punto puesto a mano). Sin ellas, la localidad se puede
 * buscar por nombre pero no cuenta para una zona dibujada.
 */
function plausible([lat, lng], [clat, clng]) {
  if (lat == null) return [null, null];
  if (CABA.some((poly) => inside([lat, lng], poly))) return [null, null];
  if (clat != null && Math.hypot(lat - clat, lng - clng) > FAR) return [null, null];
  return [lat, lng];
}

// [id, nombre, partido (null si es el partido), camino de MercadoLibre, slug de Argenprop, lat, lng]
const rows = [];
for (const stateId of STATES) {
  const state = await get(`states/${stateId}`);
  const s = slug(state.name);
  for (const c of state.cities) {
    const city = await get(`cities/${c.id}`);
    const cs = slug(city.name);
    rows.push([cs, city.name, null, `${s}/${cs}`, `partido-de-${cs}`, ...geo(city)]);
    const center = geo(city);
    const hoods = await pool(city.neighborhoods ?? [], 4, (h) => get(`neighborhoods/${h.id}`));
    for (const h of hoods) {
      const hs = slug(h.name);
      rows.push([`${cs}/${hs}`, h.name, city.name, `${s}/${cs}/${hs}`, hs, ...plausible(geo(h), center)]);
    }
    process.stdout.write(`${city.name} (${hoods.length}) · `);
  }
}
const ids = new Set();
const unique = rows.filter((r) => !ids.has(r[0]) && ids.add(r[0]));
writeFileSync(OUT, JSON.stringify(unique));
console.log(`\n${unique.length} lugares`);
