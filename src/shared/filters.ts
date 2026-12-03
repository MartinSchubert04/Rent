// Lo que se decide despues de buscar, sin volver a pedirle nada a los sitios: juntar el mismo
// departamento publicado varias veces (en varios sitios o en el mismo), y los filtros de la interfaz (ambientes, total
// minimo y maximo, m² minimos y maximos, temporarios, avisos sin expensas, la zona dibujada). Siempre ordenado por total, del mas barato.
import { inside } from "./geo.ts";
import type { Listing, Priced, Query } from "./types.ts";

/**
 * La calle y el numero de una direccion, para comparar: sin tildes, en minusculas, sin "al", "av."
 * ni lo que sigue al numero ("Zárate 1418, Villa Lynch" → "zarate 1418", "Sáenz Peña Al 2536 Planta
 * Baja" → "saenz pena 2536"). null si no tiene numero.
 */
export function streetKey(address: string): string | null {
  const s = address
    .split(",")[0]
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\b(al|av|avenida|calle|nro|n)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const m = s.match(/^([a-z][a-z0-9 ]*?) (\d+)(?!\d)/);
  return m ? `${m[1]} ${m[2]}` : null;
}

const money = (a: Priced["rent"] | null, b: Priced["rent"] | null) => a != null && b != null && a.currency === b.currency && a.amount === b.amount;

/**
 * El mismo departamento publicado dos veces (en otro sitio, o en el mismo por otra inmobiliaria):
 * mismo alquiler (y mismas expensas si las dos las dicen); en el mismo lugar (a menos de ~40 m, o
 * la misma calle y numero a menos de ~3 km: MercadoLibre a veces pone el punto lejos), y del mismo
 * tamaño (mismos m², o si falta alguno, mismos ambientes: los sitios a veces cuentan distinto los
 * ambientes de un mismo depto).
 */
function same(a: Priced, b: Priced): boolean {
  if (!money(a.rent, b.rent)) return false;
  if (a.expenses && b.expenses && !money(a.expenses, b.expenses)) return false;
  const geo = a.lat != null && a.lng != null && b.lat != null && b.lng != null;
  const dLat = geo ? Math.abs(a.lat! - b.lat!) : Infinity;
  const dLng = geo ? Math.abs(a.lng! - b.lng!) : Infinity;
  const near = dLat < 0.0004 && dLng < 0.0005;
  const street = streetKey(a.address);
  const sameStreet = street != null && street === streetKey(b.address) && (!geo || (dLat < 0.03 && dLng < 0.03));
  if (!near && !sameStreet) return false;
  if (a.m2 != null && b.m2 != null) return Math.abs(a.m2 - b.m2) <= 1;
  return a.rooms == null || b.rooms == null || a.rooms === b.rooms;
}

/**
 * Deja uno por departamento: el que mas datos tiene (con expensas, con fotos), con cuantas
 * publicaciones son (`posts`) y en `also` los otros sitios donde esta.
 */
export function dedupe(list: Priced[]): Priced[] {
  const score = (p: Priced) => (p.expenses ? 2 : 0) + (p.photos.length ? 1 : 0);
  const out: Priced[] = [];
  for (const p of [...list].sort((a, b) => score(b) - score(a))) {
    const twin = out.find((o) => same(o, p));
    if (!twin) {
      out.push({ ...p, also: [], posts: 1 });
      continue;
    }
    twin.posts = (twin.posts ?? 1) + 1;
    if (p.site !== twin.site && !twin.also.some((a) => a.site === p.site)) twin.also = [...twin.also, { site: p.site, url: p.url }];
  }
  return out;
}

export function applyFilters(list: Priced[], q: Query): Priced[] {
  return list
    .filter((p) => !q.rooms.length || (p.rooms != null && q.rooms.includes(Math.min(p.rooms, 4))))
    .filter((p) => q.minTotal == null || p.total >= q.minTotal)
    .filter((p) => q.maxTotal == null || p.total <= q.maxTotal)
    .filter((p) => q.minM2 == null || (p.m2 != null && p.m2 >= q.minM2))
    .filter((p) => q.maxM2 == null || p.m2 == null || p.m2 <= q.maxM2)
    .filter((p) => q.temporary || !p.temporary)
    .filter((p) => q.unknownExpenses || p.expenses != null)
    .filter((p) => !q.zone || (p.lat != null && p.lng != null && inside([p.lat, p.lng], q.zone)))
    .sort((a, b) => a.total - b.total);
}

/** Lo que se le pide a los sitios para estos ambientes: el rango que cubre la eleccion (4 = 4 o mas). */
export function roomRange(rooms: number[]): { min: number; max: number | null } | null {
  if (!rooms.length) return null;
  const min = Math.min(...rooms);
  const max = Math.max(...rooms);
  return { min, max: max >= 4 ? null : max };
}

/**
 * Un alquiler mensual creible. Fuera de esto son precios por dia de temporarios, cocheras o
 * errores de carga ("$ 10.000"), que taparian a los de verdad al ordenar por precio.
 */
export function plausible(l: Listing): boolean {
  const { amount, currency } = l.rent;
  return currency === "USD" ? amount >= 150 && amount <= 30_000 : amount >= 100_000 && amount <= 50_000_000;
}

/** Temporarios: por dia, por semana, con muebles para estadias cortas. */
export const isTemporary = (text: string) => /temporari|temporal|por d[ií]a|por semana|por noche|airbnb/i.test(text);
