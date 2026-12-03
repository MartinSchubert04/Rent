// Las alertas, sin red ni base de datos: cuando toca correr cada una (como un cron: cada N horas o a
// ciertas horas de ciertos dias), como se cuenta su horario, que avisos se mandan (los nuevos o los
// mas baratos o los recomendados) y el texto del mensaje de WhatsApp.
import { breakdown, specs } from "./describe.ts";
import { pesos } from "./money.ts";
import { place } from "./places.ts";
import { normalize, toHash } from "./query.ts";
import type { Priced, Schedule, Watch } from "./types.ts";

export const EVERY_HOURS = [1, 2, 3, 6, 12, 24];
export const DAYS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** La primera vez que toca correr despues de `after` (hora local del servidor). */
export function nextRun(s: Schedule, after: number): number | null {
  if (s.kind === "every") return after + s.hours * 3_600_000;
  if (!s.times.length || !s.days.length) return null;
  const times = [...s.times].sort();
  const base = new Date(after);
  for (let d = 0; d < 8; d++) {
    const day = new Date(base.getFullYear(), base.getMonth(), base.getDate() + d);
    if (!s.days.includes(day.getDay())) continue;
    for (const t of times) {
      const [h, m] = t.split(":").map(Number);
      const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m).getTime();
      if (at > after) return at;
    }
  }
  return null;
}

/** "Cada 6 horas", "Todos los días a las 09:00 y 18:00", "Lun, Mié, Vie a las 09:00". */
export function describeSchedule(s: Schedule): string {
  if (s.kind === "every") return s.hours === 1 ? "Cada hora" : s.hours === 24 ? "Una vez por día" : `Cada ${s.hours} horas`;
  const times = [...s.times].sort();
  const at = times.length > 1 ? `${times.slice(0, -1).join(", ")} y ${times.at(-1)}` : (times[0] ?? "—");
  const days = s.days.length === 7 ? "Todos los días" : [...s.days].sort().map((d) => DAYS[d]).join(", ");
  return `${days} a las ${at}`;
}

export function normalizeSchedule(raw: unknown): Schedule {
  const r = (raw ?? {}) as Partial<{ kind: string; hours: number; times: unknown; days: unknown }>;
  if (r.kind === "at") {
    const times = Array.isArray(r.times) ? [...new Set(r.times.filter((t): t is string => typeof t === "string" && TIME.test(t)))].sort() : [];
    const days = Array.isArray(r.days) ? [...new Set(r.days.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : [];
    return { kind: "at", times: times.length ? times : ["09:00"], days: days.length ? days : [0, 1, 2, 3, 4, 5, 6] };
  }
  const hours = EVERY_HOURS.includes(Number(r.hours)) ? Number(r.hours) : 6;
  return { kind: "every", hours };
}

/** Una alerta completa a partir de lo que mando la interfaz (o de lo guardado por una version vieja). */
export function normalizeWatch(raw: Partial<Watch> & { id: string }): Watch {
  const query = normalize(raw.query);
  const count = Number.isInteger(raw.count) && raw.count! >= 1 && raw.count! <= 20 ? raw.count! : 5;
  return {
    id: raw.id,
    name: typeof raw.name === "string" && raw.name.trim() ? raw.name.trim().slice(0, 80) : defaultName(query.areas),
    query,
    schedule: normalizeSchedule(raw.schedule),
    onlyNew: raw.onlyNew !== false,
    count,
    enabled: raw.enabled !== false,
    lastRun: typeof raw.lastRun === "number" ? raw.lastRun : null,
    nextRun: typeof raw.nextRun === "number" ? raw.nextRun : null,
    lastResult: typeof raw.lastResult === "string" ? raw.lastResult : null,
  };
}

/** "Palermo, Villa Crespo" o "Palermo y 3 más". */
export function defaultName(areas: string[]): string {
  const names = areas.map((a) => place(a)?.name ?? a);
  if (!names.length) return "Mi búsqueda";
  return names.length <= 2 ? names.join(", ") : `${names[0]} y ${names.length - 1} más`;
}

/** Las claves de un aviso: su link y los de los otros sitios donde esta (el mismo depto no se repite). */
export const keysOf = (p: Priced) => [p.url, ...p.also.map((a) => a.url)];

/** Que avisos mandar: los `count` primeros (mas baratos o recomendados), o solo los que no estan en `seen`. */
export function pick(list: Priced[], seen: Set<string>, onlyNew: boolean, count: number): Priced[] {
  const fresh = onlyNew ? list.filter((p) => !keysOf(p).some((k) => seen.has(k))) : list;
  return fresh.slice(0, count);
}

/** El mensaje de WhatsApp: los avisos con su total, el desglose, los datos, la direccion y el link. */
export function alertText(w: Watch, items: Priced[], total: number, usd: number, base: string): string {
  const head = `*Rent · ${w.name}*`;
  const best = w.query.sort === "best";
  const what = w.onlyNew
    ? `${items.length} ${items.length === 1 ? "aviso nuevo" : "avisos nuevos"} (de ${total}), ${best ? "los recomendados primero" : "del más barato"}:`
    : `Los ${items.length} ${best ? "recomendados" : "más baratos"} (de ${total}):`;
  const rows = items.map((p) => {
    const parts = breakdown(p, usd)
      .map((x) => `${x.label} ${x.value}`)
      .join(" + ");
    const info = [specs(p), [p.address, p.area].filter(Boolean).join(", ")].filter(Boolean).join(" · ");
    return [`*${pesos(p.total)}*/mes${p.expenses ? "" : " (sin expensas informadas)"}`, parts, info, p.url].join("\n");
  });
  return [head, what, "", rows.join("\n\n"), "", `Ver todo: ${base}/#${toHash(w.query)}`].join("\n");
}
