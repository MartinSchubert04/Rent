// La busqueda por defecto, validarla y pasarla a la URL de la pagina (para compartirla o volver a
// ella) y de vuelta. Los datos viejos o a medias se completan con normalize().
import { place } from "./places.ts";
import type { Query, SiteId } from "./types.ts";

export const SITE_IDS: SiteId[] = ["mercadolibre", "zonaprop", "argenprop"];

export const SITE_NAME: Record<SiteId, string> = {
  mercadolibre: "MercadoLibre",
  zonaprop: "Zonaprop",
  argenprop: "Argenprop",
};

export const MAX_AREAS = 6;

export const defaultQuery = (): Query => ({
  areas: [],
  rooms: [],
  maxTotal: null,
  minM2: null,
  temporary: false,
  unknownExpenses: true,
  sites: [...SITE_IDS],
});

const nums = (v: unknown) => (Array.isArray(v) ? v.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 4) : []);
const num = (v: unknown) => (v == null || v === "" || !Number.isFinite(Number(v)) || Number(v) <= 0 ? null : Number(v));

export function normalize(raw: Partial<Query> | null | undefined): Query {
  const d = defaultQuery();
  const r = raw ?? {};
  const sites = Array.isArray(r.sites) ? r.sites.filter((s): s is SiteId => SITE_IDS.includes(s as SiteId)) : d.sites;
  return {
    areas: Array.isArray(r.areas) ? [...new Set(r.areas.filter((a) => typeof a === "string" && place(a)))].slice(0, MAX_AREAS) : [],
    rooms: [...new Set(nums(r.rooms))].sort(),
    maxTotal: num(r.maxTotal),
    minM2: num(r.minM2),
    temporary: typeof r.temporary === "boolean" ? r.temporary : d.temporary,
    unknownExpenses: typeof r.unknownExpenses === "boolean" ? r.unknownExpenses : d.unknownExpenses,
    sites: sites.length ? sites : d.sites,
  };
}

/** Que le falta a la busqueda para poder correrla, en palabras. null si esta lista. */
export function problem(q: Query): string | null {
  if (!q.areas.length) return "Elegí al menos un barrio";
  if (!q.sites.length) return "Prendé al menos un sitio";
  return null;
}

/** Lo que va al servidor: solo lo que cambia que hay que pedirle a los sitios. */
export function searchParams(q: Query): URLSearchParams {
  const p = new URLSearchParams();
  p.set("areas", q.areas.join(","));
  if (q.rooms.length) p.set("rooms", q.rooms.join(","));
  p.set("sites", q.sites.join(","));
  return p;
}

/** La busqueda entera en la URL de la pagina (#...), para volver o compartirla. */
export function toHash(q: Query): string {
  const p = searchParams(q);
  if (q.maxTotal) p.set("max", String(q.maxTotal));
  if (q.minM2) p.set("m2", String(q.minM2));
  if (q.temporary) p.set("temp", "1");
  if (!q.unknownExpenses) p.set("exp", "1");
  return p.toString();
}

export function fromParams(p: URLSearchParams): Query {
  const list = (k: string) => (p.get(k) ? p.get(k)!.split(",").filter(Boolean) : undefined);
  return normalize({
    areas: list("areas"),
    rooms: list("rooms")?.map(Number),
    sites: list("sites") as SiteId[] | undefined,
    maxTotal: p.get("max") ? Number(p.get("max")) : null,
    minM2: p.get("m2") ? Number(p.get("m2")) : null,
    temporary: p.get("temp") === "1",
    unknownExpenses: p.get("exp") !== "1",
  });
}
