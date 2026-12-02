// Cache en SQLite (node:sqlite, sin dependencias): lo que no cambia seguido se guarda para no volver
// a pedirlo. Las expensas y la ubicacion de un aviso (14 dias), el id de un barrio en Zonaprop (60
// dias), el dolar (6 h) y las busquedas enteras (20 min). Al arrancar borra lo de mas de 60 dias, y
// si pasa de MAX_ROWS borra lo mas viejo: no crece sin limite.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const MAX_ROWS = 200_000;
const KEEP = 60 * 86_400_000;

export const DAY = 86_400_000;
export const HOUR = 3_600_000;
export const MINUTE = 60_000;

let db: DatabaseSync | null = null;

/** La base (la usan tambien las alertas, en su propia tabla). */
export function database(): DatabaseSync {
  return open();
}

function open(): DatabaseSync {
  if (db) return db;
  const dir = process.env.RENT_DATA ?? "data";
  mkdirSync(dir, { recursive: true });
  db = new DatabaseSync(join(dir, "cache.db"));
  db.exec("PRAGMA journal_mode = WAL; CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL, at INTEGER NOT NULL); CREATE INDEX IF NOT EXISTS kv_at ON kv(at);");
  db.prepare("DELETE FROM kv WHERE at < ?").run(Date.now() - KEEP);
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM kv").get() as { n: number };
  if (n > MAX_ROWS) db.prepare("DELETE FROM kv WHERE key IN (SELECT key FROM kv ORDER BY at LIMIT ?)").run(n - MAX_ROWS);
  return db;
}

/** El valor guardado si tiene menos de `maxAge` ms; si no, undefined. */
export function get<T>(key: string, maxAge: number): T | undefined {
  const row = open().prepare("SELECT value, at FROM kv WHERE key = ?").get(key) as { value: string; at: number } | undefined;
  if (!row || Date.now() - row.at > maxAge) return undefined;
  return JSON.parse(row.value) as T;
}

export function set(key: string, value: unknown) {
  open().prepare("INSERT OR REPLACE INTO kv (key, value, at) VALUES (?, ?, ?)").run(key, JSON.stringify(value), Date.now());
}

/** get() o, si no hay, lo calcula, lo guarda y lo devuelve. */
export async function cached<T>(key: string, maxAge: number, make: () => Promise<T>): Promise<T> {
  const hit = get<T>(key, maxAge);
  if (hit !== undefined) return hit;
  const v = await make();
  set(key, v);
  return v;
}
