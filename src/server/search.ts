// La busqueda: para cada sitio elegido (en paralelo) recorre los barrios de a uno, junta los avisos
// mas baratos, descarta precios imposibles, los pasa a pesos con el dolar del dia, junta el mismo
// departamento publicado en varios sitios y ordena por total. Cada vez que un sitio termina un
// barrio manda el resultado parcial (la interfaz lo muestra sin esperar al resto) y el avance. Con
// una zona dibujada, el sitio que sabe buscar por poligono (Zonaprop) la pide entera en vez de ir
// por los barrios que toca. El resultado completo se guarda 20 minutos: repetir la misma busqueda
// no vuelve a los sitios.
import { MINUTE, get, set } from "./cache.ts";
import { Blocked } from "./browser.ts";
import { usd } from "./fx.ts";
import { Unknown } from "./net.ts";
import { argenprop } from "./sites/argenprop.ts";
import { mercadolibre } from "./sites/mercadolibre.ts";
import { zonaprop, zonapropZone } from "./sites/zonaprop.ts";
import { nearby } from "./nearby.ts";
import { dedupe, plausible, roomRange } from "../shared/filters.ts";
import { priced } from "../shared/money.ts";
import { place } from "../shared/places.ts";
import { SITE_NAME, searchParams } from "../shared/query.ts";
import type { LatLng } from "../shared/geo.ts";
import type { Listing, Query, SearchResult, SiteId, SiteReport } from "../shared/types.ts";
import type { Usd } from "./fx.ts";

type Rooms = { min: number; max: number | null } | null;

interface Adapter {
  /** Un lugar; con zona dibujada, el sitio puede descartar antes lo que cae afuera. */
  area: (area: string, rooms: Rooms, garage: boolean, zone: LatLng[] | null) => Promise<Listing[]>;
  /** Buscar adentro de una zona dibujada, si el sitio sabe. */
  zone?: (zone: LatLng[], rooms: Rooms, garage: boolean) => Promise<Listing[]>;
}

export const ADAPTERS: Record<SiteId, Adapter> = {
  mercadolibre: { area: mercadolibre },
  zonaprop: { area: zonaprop, zone: zonapropZone },
  argenprop: { area: argenprop },
};

/** Lo que recorre un sitio: los barrios uno por uno, o la zona dibujada entera si sabe buscarla. */
function steps(site: SiteId, q: Query): { name: string; get: (rooms: Rooms) => Promise<Listing[]> }[] {
  const { area, zone } = ADAPTERS[site];
  if (q.zone && zone) return [{ name: "la zona dibujada", get: (rooms) => zone(q.zone!, rooms, q.garage) }];
  return q.areas.map((a) => ({ name: place(a)?.name ?? a, get: (rooms) => area(a, rooms, q.garage, q.zone) }));
}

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
  // Lo que tira el codigo corrido en la pagina llega como "Error: ..."; y si ya nombra al sitio, no se repite.
  const msg = (e instanceof Error ? e.message : String(e)).replace(/^(Uncaught )?Error: /, "");
  if (/timeout|timed out|aborted/i.test(msg)) return `${name} tardó demasiado en responder`;
  if (/ENOTFOUND|ECONNREFUSED|fetch failed|network/i.test(msg)) return `No se pudo conectar con ${name}`;
  return msg.startsWith(name) ? msg : `${name}: ${msg}`;
}

/** Lo que lleva juntado cada sitio. */
interface Run {
  listings: Listing[];
  report: SiteReport;
}

async function runSite(run: Run, q: Query, onProgress: (p: Progress) => void, onPart: () => void): Promise<void> {
  const { site } = run.report;
  const t0 = Date.now();
  const errors: string[] = [];
  const missing: string[] = [];
  const rooms = roomRange(q.rooms);
  const todo = steps(site, q);
  for (const [i, step] of todo.entries()) {
    onProgress({ site, area: step.name, done: i, total: todo.length });
    try {
      run.listings.push(...(await step.get(rooms)));
    } catch (e) {
      if (e instanceof Unknown) missing.push(e.message);
      else errors.push(explain(site, e));
      if (e instanceof Blocked) break;
    } finally {
      const error = errors.length ? [...new Set(errors)].join(" · ") : null;
      run.report = { ...run.report, count: run.listings.length, error, missing: [...missing], ms: Date.now() - t0 };
    }
    if (i < todo.length - 1) onPart();
  }
  run.report = { ...run.report, done: true };
  onProgress({ site, area: "", done: todo.length, total: todo.length });
  onPart();
}

/**
 * El resultado con lo que hay hasta ahora: en pesos, sin duplicados, con lo que tiene cerca cada uno
 * (para los recomendados), del mas barato al mas caro.
 */
function assemble(q: Query, runs: Run[], dollar: Usd): SearchResult {
  const all = runs.flatMap((r) => r.listings).filter(plausible);
  const listings = dedupe(all.map((l) => priced(l, dollar.rate)))
    .map((p) => (p.lat != null && p.lng != null ? { ...p, near: nearby(p.lat, p.lng) } : p))
    .sort((a, b) => a.total - b.total);
  const complete = runs.every((r) => r.report.done);
  return { query: q, listings, sites: runs.map((r) => r.report), usd: dollar, at: Date.now(), complete };
}

/**
 * Busca en los sitios. `onPart` recibe el resultado parcial cada vez que un sitio termina un barrio;
 * la promesa da el completo.
 */
export async function search(q: Query, onProgress: (p: Progress) => void = () => {}, onPart: (r: SearchResult) => void = () => {}): Promise<SearchResult> {
  const key = `search:${searchParams(q).toString()}`;
  const hit = get<SearchResult>(key, KEEP);
  // (los guardados antes de v0.2.0 no tienen complete ni done: siempre estan completos; ni missing)
  if (hit) return { ...hit, query: q, complete: true, sites: hit.sites.map((r) => ({ ...r, done: true, missing: r.missing ?? [] })) };
  const inFlight = running.get(key);
  if (inFlight) return inFlight;
  const job = (async () => {
    const dollar = await usd();
    const runs: Run[] = q.sites.map((site) => ({ listings: [], report: { site, count: 0, error: null, ms: 0, done: false, missing: [] } }));
    const part = () => {
      const r = assemble(q, runs, dollar);
      if (!r.complete) onPart(r);
    };
    await Promise.all(runs.map((r) => runSite(r, q, onProgress, part)));
    const result = assemble(q, runs, dollar);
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
