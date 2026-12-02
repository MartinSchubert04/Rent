// La busqueda: para cada sitio elegido (en paralelo) recorre los barrios de a uno, junta los avisos
// mas baratos, descarta precios imposibles, los pasa a pesos con el dolar del dia, junta el mismo
// departamento publicado en varios sitios y ordena por total. Avisa el avance (para la barra de la
// interfaz) y guarda el resultado 20 minutos: repetir la misma busqueda no vuelve a los sitios.
import { MINUTE, get, set } from "./cache.ts";
import { Blocked } from "./browser.ts";
import { usd } from "./fx.ts";
import { argenprop } from "./sites/argenprop.ts";
import { mercadolibre } from "./sites/mercadolibre.ts";
import { zonaprop } from "./sites/zonaprop.ts";
import { dedupe, plausible, roomRange } from "../shared/filters.ts";
import { priced } from "../shared/money.ts";
import { place } from "../shared/places.ts";
import { SITE_NAME, searchParams } from "../shared/query.ts";
import type { Listing, Query, SearchResult, SiteId, SiteReport } from "../shared/types.ts";

type Adapter = (area: string, rooms: { min: number; max: number | null } | null) => Promise<Listing[]>;

export const ADAPTERS: Record<SiteId, Adapter> = { mercadolibre, zonaprop, argenprop };

export interface Progress {
  site: SiteId;
  area: string;
  done: number;
  total: number;
}

const KEEP = 20 * MINUTE;
const running = new Map<string, Promise<SearchResult>>();

/** El mensaje de un error de un sitio, en palabras. */
export function explain(site: SiteId, e: unknown): string {
  const name = SITE_NAME[site];
  if (e instanceof Blocked) return `${name} pide verificar que no sos un robot; probá más tarde`;
  const msg = e instanceof Error ? e.message : String(e);
  if (/timeout|timed out|aborted/i.test(msg)) return `${name} tardó demasiado en responder`;
  if (/ENOTFOUND|ECONNREFUSED|fetch failed|network/i.test(msg)) return `No se pudo conectar con ${name}`;
  return `${name}: ${msg}`;
}

async function runSite(site: SiteId, q: Query, onProgress: (p: Progress) => void): Promise<{ listings: Listing[]; report: SiteReport }> {
  const t0 = Date.now();
  const listings: Listing[] = [];
  const errors: string[] = [];
  const rooms = roomRange(q.rooms);
  for (const [i, area] of q.areas.entries()) {
    onProgress({ site, area: place(area)?.name ?? area, done: i, total: q.areas.length });
    try {
      listings.push(...(await ADAPTERS[site](area, rooms)));
    } catch (e) {
      errors.push(explain(site, e));
      if (e instanceof Blocked) break;
    }
  }
  onProgress({ site, area: "", done: q.areas.length, total: q.areas.length });
  const error = errors.length ? [...new Set(errors)].join(" · ") : null;
  return { listings, report: { site, count: listings.length, error, ms: Date.now() - t0 } };
}

export async function search(q: Query, onProgress: (p: Progress) => void = () => {}): Promise<SearchResult> {
  const key = `search:${searchParams(q).toString()}`;
  const hit = get<SearchResult>(key, KEEP);
  if (hit) return { ...hit, query: q };
  const inFlight = running.get(key);
  if (inFlight) return inFlight;
  const job = (async () => {
    const dollar = await usd();
    const runs = await Promise.all(q.sites.map((s) => runSite(s, q, onProgress)));
    const all = runs.flatMap((r) => r.listings).filter(plausible);
    const listings = dedupe(all.map((l) => priced(l, dollar.rate))).sort((a, b) => a.total - b.total);
    const result: SearchResult = { query: q, listings, sites: runs.map((r) => r.report), usd: dollar, at: Date.now() };
    if (runs.every((r) => !r.report.error)) set(key, result);
    return result;
  })();
  running.set(key, job);
  try {
    return await job;
  } finally {
    running.delete(key);
  }
}
