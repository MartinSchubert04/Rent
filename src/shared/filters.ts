// Lo que se decide despues de buscar, sin volver a pedirle nada a los sitios: juntar el mismo
// departamento publicado en varios sitios, y los filtros de la interfaz (ambientes, total maximo,
// m², temporarios, avisos sin expensas, la zona dibujada). Siempre ordenado por total, del mas barato.
import { inside } from "./geo.ts";
import type { Listing, Priced, Query } from "./types.ts";

/** El mismo departamento en otro sitio: a menos de ~40 m, mismo alquiler y mismos ambientes. */
function same(a: Priced, b: Priced): boolean {
  if (a.site === b.site || a.lat == null || b.lat == null || a.lng == null || b.lng == null) return false;
  const near = Math.abs(a.lat - b.lat) < 0.0004 && Math.abs(a.lng - b.lng) < 0.0005;
  return near && a.rent.currency === b.rent.currency && a.rent.amount === b.rent.amount && (a.rooms == null || b.rooms == null || a.rooms === b.rooms);
}

/**
 * Deja uno por departamento: el que mas datos tiene (con expensas, con fotos), y anota en `also`
 * donde mas esta publicado.
 */
export function dedupe(list: Priced[]): Priced[] {
  const score = (p: Priced) => (p.expenses ? 2 : 0) + (p.photos.length ? 1 : 0);
  const out: Priced[] = [];
  for (const p of [...list].sort((a, b) => score(b) - score(a))) {
    const twin = out.find((o) => same(o, p));
    if (!twin) out.push({ ...p, also: [] });
    else if (!twin.also.some((a) => a.site === p.site)) twin.also = [...twin.also, { site: p.site, url: p.url }];
  }
  return out;
}

export function applyFilters(list: Priced[], q: Query): Priced[] {
  return list
    .filter((p) => !q.rooms.length || (p.rooms != null && q.rooms.includes(Math.min(p.rooms, 4))))
    .filter((p) => q.maxTotal == null || p.total <= q.maxTotal)
    .filter((p) => q.minM2 == null || (p.m2 != null && p.m2 >= q.minM2))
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
