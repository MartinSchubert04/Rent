// El estado de la interfaz: la busqueda (guardada en la URL y en localStorage), el tema, la
// busqueda en curso (Server-Sent Events de /api/search, con el avance por sitio), el resultado y el
// aviso elegido (el que se toco en la lista o en el mapa).
import { normalize, fromParams, searchParams, toHash } from "../../shared/query.ts";
import type { Query, SearchResult, SiteId } from "../../shared/types.ts";

export type ThemeId = "neovim" | "nightshade" | "oxblood" | "paper";

export const THEMES: { id: ThemeId; label: string }[] = [
  { id: "neovim", label: "Neovim" },
  { id: "nightshade", label: "Nightshade" },
  { id: "oxblood", label: "Oxblood" },
  { id: "paper", label: "Papel" },
];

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

export const ui = $state({
  theme: (read<ThemeId>("rent.theme") ?? "neovim") as ThemeId,
});

export function applyTheme(t: ThemeId) {
  ui.theme = t;
  document.documentElement.dataset.theme = t;
  write("rent.theme", t);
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

let source: EventSource | null = null;

export function search() {
  source?.close();
  const params = searchParams(query).toString();
  remember();
  run.busy = true;
  run.error = null;
  run.progress = {};
  run.asked = params;
  select(null, "list");
  const es = new EventSource(`/api/search?${params}`);
  source = es;
  es.addEventListener("progress", (e) => {
    const p = JSON.parse((e as MessageEvent<string>).data) as SiteProgress & { site: SiteId };
    run.progress[p.site] = { area: p.area, done: p.done, total: p.total };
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
