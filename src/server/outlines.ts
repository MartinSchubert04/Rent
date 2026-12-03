// El contorno de cada lugar elegido, para resaltarlo en el mapa. Los barrios de Capital salen de
// barrios.data.json; los partidos y localidades del GBA, de OpenStreetMap (Nominatim: el limite
// administrativo con ese nombre en su partido), simplificados a ~20 m y guardados 60 dias. Nominatim
// pide un pedido por segundo como maximo y un User-Agent que diga quien pregunta: van de a uno.
import { DAY, cached } from "./cache.ts";
import { serial } from "./net.ts";
import { simplify, type LatLng } from "../shared/geo.ts";
import { barrioRing, place, type Place } from "../shared/places.ts";

const NOMINATIM = "https://nominatim.openstreetmap.org/search";
const AGENT = "Rent/1.0 (buscador de alquileres en un servidor casero)";
/** Tolerancia de la simplificacion, en grados (~20 m). */
const TOL = 0.0002;
const queue = serial(1100);

interface Hit {
  category: string;
  geojson: { type: string; coordinates: unknown };
}

/** Los anillos exteriores de un Polygon o MultiPolygon de GeoJSON, como [lat, lng] simplificados. */
export function rings(geo: Hit["geojson"]): LatLng[][] {
  const polys = (geo.type === "Polygon" ? [geo.coordinates] : geo.type === "MultiPolygon" ? geo.coordinates : []) as [number, number][][][];
  return polys
    .map((p) => simplify(p[0].map(([lng, lat]) => [lat, lng] as LatLng), TOL).map(([lat, lng]) => [Number(lat.toFixed(5)), Number(lng.toFixed(5))] as LatLng))
    .filter((r) => r.length >= 4);
}

/** Lo que se le pregunta a Nominatim por un lugar del GBA: con su partido, que hay nombres repetidos. */
export function nominatimQueries(p: Place): string[] {
  if (p.kind === "localidad") return [`${p.name}, Partido de ${p.parent}, Buenos Aires`];
  return [`Partido de ${p.name}, Buenos Aires`, `${p.name}, Buenos Aires`];
}

async function fromOsm(p: Place): Promise<LatLng[][] | null> {
  for (const q of nominatimQueries(p)) {
    const url = `${NOMINATIM}?format=jsonv2&countrycodes=ar&limit=5&polygon_geojson=1&q=${encodeURIComponent(q)}`;
    const hits = await queue(async () => {
      const r = await fetch(url, { headers: { "user-agent": AGENT, "accept-language": "es" }, signal: AbortSignal.timeout(15_000) });
      if (!r.ok) throw new Error(`Nominatim respondió ${r.status}`);
      return (await r.json()) as Hit[];
    });
    const hit = hits.find((h) => h.category === "boundary" && /Polygon/.test(h.geojson?.type ?? ""));
    if (hit) return rings(hit.geojson);
  }
  return null;
}

/** El contorno de un lugar (uno o mas anillos), o null si no se encuentra. */
export async function outline(id: string): Promise<LatLng[][] | null> {
  const ring = barrioRing(id);
  if (ring) return [ring];
  const p = place(id);
  if (!p || p.kind === "barrio") return null;
  return cached(`outline:${id}`, 60 * DAY, () => fromOsm(p)).catch(() => null);
}
