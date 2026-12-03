// Las alertas: busquedas guardadas en la base que el servidor corre solo, como un cron (cada N horas
// o a ciertas horas), y que mandan los avisos (nuevos o los mas baratos) por WhatsApp. Se revisa
// cada minuto cuales tocan; corren de a una, con la misma busqueda que la interfaz (y su cache).
import { randomUUID } from "node:crypto";
import { database } from "./cache.ts";
import { search } from "./search.ts";
import { sendToMe } from "./whatsapp.ts";
import { alertText, keysOf, nextRun, normalizeWatch, pick } from "../shared/alerts.ts";
import { applyFilters } from "../shared/filters.ts";
import { problem } from "../shared/query.ts";
import { inOrder } from "../shared/score.ts";
import type { Watch } from "../shared/types.ts";

/** La direccion de Rent para el link "Ver todo" del mensaje. */
const BASE = (process.env.RENT_URL ?? "http://mrtn-server:7720").replace(/\/$/, "");
/** Cuantos links vistos se recuerdan por alerta (los mas nuevos). */
const MAX_SEEN = 5_000;

function db() {
  const d = database();
  d.exec("CREATE TABLE IF NOT EXISTS watches (id TEXT PRIMARY KEY, data TEXT NOT NULL, seen TEXT NOT NULL DEFAULT '[]')");
  return d;
}

export function list(): Watch[] {
  const rows = db().prepare("SELECT data FROM watches").all() as { data: string }[];
  return rows.map((r) => normalizeWatch(JSON.parse(r.data) as Watch)).sort((a, b) => a.name.localeCompare(b.name));
}

export function getWatch(id: string): Watch | null {
  const row = db().prepare("SELECT data FROM watches WHERE id = ?").get(id) as { data: string } | undefined;
  return row ? normalizeWatch(JSON.parse(row.data) as Watch) : null;
}

function store(w: Watch) {
  db().prepare("INSERT INTO watches (id, data) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data").run(w.id, JSON.stringify(w));
}

/** Crea o actualiza una alerta con lo que mando la interfaz; recalcula cuando corre. */
export function save(raw: Partial<Watch>, id: string = randomUUID()): Watch | { error: string } {
  const old = getWatch(id);
  const w = normalizeWatch({ ...old, ...raw, id, lastRun: old?.lastRun ?? null, lastResult: old?.lastResult ?? null });
  const err = problem(w.query);
  if (err) return { error: err };
  w.nextRun = w.enabled ? nextRun(w.schedule, Date.now()) : null;
  store(w);
  return w;
}

export function remove(id: string) {
  db().prepare("DELETE FROM watches WHERE id = ?").run(id);
}

function seenOf(id: string): Set<string> {
  const row = db().prepare("SELECT seen FROM watches WHERE id = ?").get(id) as { seen: string } | undefined;
  return new Set(row ? (JSON.parse(row.seen) as string[]) : []);
}

/** Corre una alerta ahora: busca, elige que mandar, lo manda y anota que paso. */
export async function runWatch(id: string): Promise<Watch | null> {
  const w = getWatch(id);
  if (!w) return null;
  let result: string;
  try {
    const r = await search(w.query);
    const list = inOrder(applyFilters(r.listings, w.query), w.query.sort);
    const seen = seenOf(id);
    const items = pick(list, seen, w.onlyNew, w.count);
    const failed = r.sites.filter((s) => s.error).length;
    if (items.length) {
      await sendToMe(alertText(w, items, list.length, r.usd.rate, BASE));
      result = w.onlyNew
        ? `Mandé ${items.length} ${items.length === 1 ? "aviso nuevo" : "avisos nuevos"}`
        : `Mandé los ${items.length} ${w.query.sort === "best" ? "recomendados" : "más baratos"}`;
    } else {
      result = list.length ? "Sin avisos nuevos" : "No hay avisos con esos filtros";
    }
    if (failed) result += ` (${failed} ${failed === 1 ? "sitio falló" : "sitios fallaron"})`;
    // Todo lo que se vio cuenta como visto (no solo lo mandado): la proxima vez, "nuevo" es lo que
    // aparecio despues.
    const keys = [...seen, ...list.flatMap(keysOf)];
    db().prepare("UPDATE watches SET seen = ? WHERE id = ?").run(JSON.stringify([...new Set(keys)].slice(-MAX_SEEN)), id);
  } catch (e) {
    result = e instanceof Error ? e.message : String(e);
  }
  const now = Date.now();
  const fresh = getWatch(id) ?? w;
  const done: Watch = { ...fresh, lastRun: now, lastResult: result, nextRun: fresh.enabled ? nextRun(fresh.schedule, now) : null };
  store(done);
  return done;
}

let busy = false;

/** Corre las alertas que ya tocaban (de a una). */
async function tick() {
  if (busy) return;
  busy = true;
  try {
    for (const w of list()) {
      if (w.enabled && w.nextRun != null && w.nextRun <= Date.now()) await runWatch(w.id);
    }
  } finally {
    busy = false;
  }
}

/** Arranca el reloj de las alertas (cada minuto). Devuelve como pararlo. */
export function startWatches(): () => void {
  const timer = setInterval(() => void tick(), 60_000);
  void tick();
  return () => clearInterval(timer);
}
