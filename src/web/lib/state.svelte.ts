// El estado de la interfaz: la busqueda (guardada en la URL y en localStorage), la zona dibujada en
// el mapa, la busqueda en curso (Server-Sent Events de /api/search, con el avance por sitio), el
// resultado y el aviso elegido (el que se toco en la lista o en el mapa).
import { simplify, type LatLng } from "../../shared/geo.ts";
import { areasIn } from "../../shared/places.ts";
import { MAX_AREAS, normalize, fromParams, searchParams, toHash } from "../../shared/query.ts";
import type { Query, SearchResult, SiteId } from "../../shared/types.ts";

/** Cuanto se simplifica el trazo de la zona, en grados (~20 m). */
const ZONE_TOL = 0.0002;

const read = <T>(key: string): T | null => {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
};

const write = (key: string, v: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    // sin lugar o sin permiso: se pierde al recargar, nada mas
  }
};

function initialQuery(): Query {
  const hash = location.hash.slice(1);
  if (hash) return fromParams(new URLSearchParams(hash));
  return normalize(read<Partial<Query>>("rent.query"));
}

export const query = $state<Query>(initialQuery());

export interface SiteProgress {
  area: string;
  done: number;
  total: number;
}

export const run = $state({
  busy: false,
  progress: {} as Partial<Record<SiteId, SiteProgress>>,
  result: null as SearchResult | null,
  error: null as string | null,
  /** Lo que se le pidio al servidor la ultima vez (para saber si hay que volver a buscar). */
  asked: "",
  /** Cuenta las busquedas: el mapa encuadra una vez por busqueda, con los primeros resultados. */
  id: 0,
});

export const selection = $state({
  id: null as string | null,
  /** De donde vino la eleccion: el mapa mueve la lista, la lista mueve el mapa. */
  from: "list" as "list" | "map",
});

export const select = (id: string | null, from: "list" | "map") => {
  selection.id = id;
  selection.from = from;
};

/** Guarda la busqueda (localStorage y la URL, para volver o compartirla). */
export function remember() {
  const q = $state.snapshot(query);
  write("rent.query", q);
  history.replaceState(null, "", `#${toHash(q)}`);
}

/** Si lo que cambio en la busqueda necesita volver a preguntarle a los sitios. */
export const stale = () => searchParams(query).toString() !== run.asked;

export const draw = $state({
  /** Dibujando: el mapa no se mueve y el dedo o el mouse trazan la zona. */
  on: false,
  error: null as string | null,
});

/** La zona recien trazada: se simplifica, se ve que barrios toca y se busca en ellos. */
export function setZone(path: LatLng[]) {
  draw.on = false;
  const zone = path.length >= 3 ? simplify([...path, path[0]], ZONE_TOL).slice(0, -1) : [];
  if (zone.length < 3) {
    draw.error = "Dibujá una zona más grande, rodeando lo que te interesa";
    return;
  }
  const areas = areasIn(zone);
  if (!areas.length) {
    draw.error = "Esa zona no toca ningún barrio de Capital";
    return;
  }
  if (areas.length > MAX_AREAS) {
    draw.error = `La zona toca ${areas.length} barrios: dibujá una más chica (hasta ${MAX_AREAS})`;
    return;
  }
  draw.error = null;
  query.zone = zone;
  query.areas = areas;
  search();
}

/**
 * Borra la zona: quedan sus barrios elegidos y vuelven los avisos de afuera que ya habia (sin buscar
 * de nuevo; como Zonaprop solo busco adentro de la zona, la busqueda queda para repetir).
 */
export function clearZone() {
  query.zone = null;
  draw.error = null;
  remember();
}

let source: EventSource | null = null;

export function search() {
  source?.close();
  const params = searchParams(query).toString();
  remember();
  run.busy = true;
  run.error = null;
  run.progress = {};
  run.asked = params;
  run.id++;
  run.result = null;
  select(null, "list");
  const es = new EventSource(`/api/search?${params}`);
  source = es;
  es.addEventListener("progress", (e) => {
    const p = JSON.parse((e as MessageEvent<string>).data) as SiteProgress & { site: SiteId };
    run.progress[p.site] = { area: p.area, done: p.done, total: p.total };
  });
  es.addEventListener("partial", (e) => {
    run.result = JSON.parse((e as MessageEvent<string>).data) as SearchResult;
  });
  es.addEventListener("result", (e) => {
    run.result = JSON.parse((e as MessageEvent<string>).data) as SearchResult;
    run.busy = false;
    es.close();
  });
  es.addEventListener("fail", (e) => {
    run.error = (JSON.parse((e as MessageEvent<string>).data) as { error: string }).error;
    run.busy = false;
    es.close();
  });
  es.onerror = () => {
    if (es.readyState === EventSource.CLOSED || run.busy) {
      if (run.busy) run.error = "Se cortó la conexión con el servidor";
      run.busy = false;
      es.close();
    }
  };
}
