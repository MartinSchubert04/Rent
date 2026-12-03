// La busqueda por defecto, validarla y pasarla a la URL de la pagina (para compartirla o volver a
// ella) y de vuelta. Los datos viejos o a medias se completan con normalize().
import type { LatLng } from "./geo.ts";
import { place } from "./places.ts";
import type { Query, SiteId } from "./types.ts";

export const SITE_IDS: SiteId[] = ["mercadolibre", "zonaprop", "argenprop"];

export const SITE_NAME: Record<SiteId, string> = {
  mercadolibre: "MercadoLibre",
  zonaprop: "Zonaprop",
  argenprop: "Argenprop",
};

/** Lugares elegidos a mano. */
export const MAX_AREAS = 8;
/**
 * Lugares de una zona dibujada (los que mas cubre): Zonaprop busca la zona entera, MercadoLibre y
 * Argenprop van lugar por lugar y cada uno cuesta ~30 s la primera vez.
 */
export const MAX_ZONE_AREAS = 12;
/** Vertices de una zona dibujada (se simplifica antes; esto es solo un tope). */
const MAX_ZONE = 300;

export const defaultQuery = (): Query => ({
  areas: [],
  zone: null,
  rooms: [],
  minTotal: null,
  maxTotal: null,
  minM2: null,
  maxM2: null,
  temporary: false,
  unknownExpenses: true,
  garage: false,
  sites: [...SITE_IDS],
  sort: "price",
});

const nums = (v: unknown) => (Array.isArray(v) ? v.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 4) : []);
/** Una zona valida: al menos 3 vertices [lat, lng] en el rango de Buenos Aires. */
function zoneOf(v: unknown): LatLng[] | null {
  if (!Array.isArray(v) || v.length < 3 || v.length > MAX_ZONE) return null;
  const ok = v.every((p) => Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === "number" && Number.isFinite(n)) && Math.abs(p[0]) < 90 && Math.abs(p[1]) < 180);
  return ok ? (v as LatLng[]).map(([a, b]) => [a, b]) : null;
}

const num = (v: unknown) => (v == null || v === "" || !Number.isFinite(Number(v)) || Number(v) <= 0 ? null : Number(v));

export function normalize(raw: Partial<Query> | null | undefined): Query {
  const d = defaultQuery();
  const r = raw ?? {};
  const sites = Array.isArray(r.sites) ? r.sites.filter((s): s is SiteId => SITE_IDS.includes(s as SiteId)) : d.sites;
  return {
    areas: Array.isArray(r.areas) ? [...new Set(r.areas.filter((a) => typeof a === "string" && place(a)))].slice(0, zoneOf(r.zone) ? MAX_ZONE_AREAS : MAX_AREAS) : [],
    zone: zoneOf(r.zone),
    rooms: [...new Set(nums(r.rooms))].sort(),
    minTotal: num(r.minTotal),
    maxTotal: num(r.maxTotal),
    minM2: num(r.minM2),
    maxM2: num(r.maxM2),
    temporary: typeof r.temporary === "boolean" ? r.temporary : d.temporary,
    unknownExpenses: typeof r.unknownExpenses === "boolean" ? r.unknownExpenses : d.unknownExpenses,
    garage: typeof r.garage === "boolean" ? r.garage : d.garage,
    sites: sites.length ? sites : d.sites,
    sort: r.sort === "best" ? "best" : "price",
  };
}

/** Que le falta a la busqueda para poder correrla, en palabras. null si esta lista. */
export function problem(q: Query): string | null {
  if (!q.areas.length) return q.zone ? "La zona no toca ningún barrio ni localidad" : "Elegí al menos un barrio o dibujá una zona";
  if (!q.sites.length) return "Prendé al menos un sitio";
  return null;
}

/**
 * Lo que va al servidor: solo lo que cambia que hay que pedirle a los sitios. La zona dibujada va
 * tambien: Zonaprop busca adentro de ella como poligono.
 */
export function searchParams(q: Query): URLSearchParams {
  const p = new URLSearchParams();
  p.set("areas", q.areas.join(","));
  if (q.rooms.length) p.set("rooms", q.rooms.join(","));
  if (q.garage) p.set("garage", "1");
  p.set("sites", q.sites.join(","));
  if (q.zone) p.set("zone", q.zone.map(([a, b]) => `${a.toFixed(5)},${b.toFixed(5)}`).join(";"));
  return p;
}

/** La busqueda entera en la URL de la pagina (#...), para volver o compartirla. */
export function toHash(q: Query): string {
  const p = searchParams(q);
  if (q.minTotal) p.set("min", String(q.minTotal));
  if (q.maxTotal) p.set("max", String(q.maxTotal));
  if (q.minM2) p.set("m2", String(q.minM2));
  if (q.maxM2) p.set("m2max", String(q.maxM2));
  if (q.temporary) p.set("temp", "1");
  if (!q.unknownExpenses) p.set("exp", "1");
  if (q.sort === "best") p.set("sort", "best");
  return p.toString();
}

export function fromParams(p: URLSearchParams): Query {
  const list = (k: string) => (p.get(k) ? p.get(k)!.split(",").filter(Boolean) : undefined);
  return normalize({
    areas: list("areas"),
    zone: p.get("zone")?.split(";").map((pt) => pt.split(",").map(Number) as LatLng) ?? null,
    rooms: list("rooms")?.map(Number),
    sites: list("sites") as SiteId[] | undefined,
    minTotal: p.get("min") ? Number(p.get("min")) : null,
    maxTotal: p.get("max") ? Number(p.get("max")) : null,
    minM2: p.get("m2") ? Number(p.get("m2")) : null,
    maxM2: p.get("m2max") ? Number(p.get("m2max")) : null,
    temporary: p.get("temp") === "1",
    unknownExpenses: p.get("exp") !== "1",
    garage: p.get("garage") === "1",
    sort: p.get("sort") === "best" ? "best" : "price",
  });
}
