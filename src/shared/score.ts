// Los recomendados ("bueno, bonito, barato"): un puntaje de 0 a 100 para cada aviso, comparandolo con
// los demas de la misma busqueda (ya filtrados). Pesa cuatro cosas:
//   barato  (30 %): el total, contra el resto de la lista.
//   rinde   (20 %): el precio por m² (lo que da cada peso).
//   espacio (15 %): los m².
//   lugar   (35 %): cerca del subte o del tren, cerca de una avenida (a una o dos cuadras: sobre la
//                   avenida misma pesa algo menos, por el ruido), en Capital, y en una zona cotizada
//                   (la mediana del precio por m² de su barrio, contra los otros barrios buscados).
// Sin m² o sin ubicacion se toma un valor por debajo del medio: lo que no se sabe no suma. Sin
// expensas informadas o sin fotos resta un poco (el total puede ser mas, y no se ve como es); los
// temporarios restan mas. Cada aviso trae los motivos en palabras, los mas fuertes primero.
import { fold } from "./places.ts";
import { pesos } from "./money.ts";
import type { Near, Priced, Query } from "./types.ts";

export interface Pick {
  p: Priced;
  /** 0 a 100. */
  score: number;
  /** Por que, en palabras ("A 2 cuadras del subte (Plaza Italia)"), los mas fuertes primero. */
  why: string[];
}

export const WEIGHTS = { price: 0.3, value: 0.2, space: 0.15, place: 0.35 };
/** Lo que vale lo que no se sabe (sin m², sin ubicacion): menos que el medio. */
const UNKNOWN = 0.35;

/** Que fraccion de `values` queda por debajo de `v` (los iguales cuentan la mitad): 0 a 1. */
export function percentile(values: number[]): (v: number) => number {
  const s = [...values].sort((a, b) => a - b);
  return (v) => {
    if (s.length < 2) return 0.5;
    let below = 0;
    let same = 0;
    for (const x of s) {
      if (x < v) below++;
      else if (x === v) same++;
    }
    return (below + Math.max(0, same - 1) / 2) / (s.length - 1);
  };
}

/** De 1 (hasta `full` metros) a 0 (desde `none`), en linea recta entre medio. */
const near = (m: number, full: number, none: number) => (m <= full ? 1 : m >= none ? 0 : (none - m) / (none - full));

const STATION_WEIGHT = { subte: 1, tren: 0.85, premetro: 0.7 };

/** Que tan bien conectado: la estacion (a 3 cuadras vale todo, a 15 nada), por tipo. */
export function transitScore(n: Near): number {
  if (!n.station) return 0;
  return near(n.station.m, 300, 1500) * STATION_WEIGHT[n.station.kind];
}

/** Cerca de una avenida: a una o tres cuadras vale todo; sobre la avenida, 0.75 (ruido); a 8, nada. */
export function avenueScore(n: Near): number {
  if (n.avenue == null) return 0;
  if (n.avenue <= 40) return 0.75;
  return near(n.avenue, 300, 800);
}

const blocks = (m: number) => Math.max(1, Math.round(m / 100));
const cuadras = (m: number) => (blocks(m) === 1 ? "1 cuadra" : `${blocks(m)} cuadras`);
const STATION_LABEL = { subte: "del subte", tren: "de la estación de tren", premetro: "del premetro" };

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0;
};

/** Los avisos con su puntaje y sus motivos, del mejor al peor. */
export function recommend(list: Priced[]): Pick[] {
  if (!list.length) return [];
  const perM2 = (p: Priced) => (p.m2 ? p.total / p.m2 : null);
  const sized = list.filter((p) => p.m2);
  const pTotal = percentile(list.map((p) => p.total));
  const pPerM2 = percentile(sized.map((p) => perM2(p)!));
  const pM2 = percentile(sized.map((p) => p.m2!));

  // Que tan cotizada es cada zona: la mediana del precio por m² de su barrio (con 3 avisos o mas).
  const byArea = new Map<string, number[]>();
  for (const p of sized) {
    const k = fold(p.area);
    byArea.set(k, [...(byArea.get(k) ?? []), perM2(p)!]);
  }
  const areaValue = new Map([...byArea].filter(([, xs]) => xs.length >= 3).map(([k, xs]) => [k, median(xs)]));
  const pArea = percentile([...areaValue.values()]);
  const prestige = (p: Priced) => (areaValue.size > 1 && areaValue.has(fold(p.area)) ? pArea(areaValue.get(fold(p.area))!) : 0.5);
  const mixed = new Set(list.map((p) => p.near?.capital ?? null).filter((c) => c != null)).size > 1;

  const picks = list.map((p): Pick => {
    const price = 1 - pTotal(p.total);
    const value = p.m2 ? 1 - pPerM2(perM2(p)!) : UNKNOWN;
    const space = p.m2 ? pM2(p.m2) : UNKNOWN;
    const transit = p.near ? transitScore(p.near) : UNKNOWN;
    const avenue = p.near ? avenueScore(p.near) : UNKNOWN;
    const capital = p.near ? (p.near.capital ? 1 : 0) : 0.5;
    const zone = prestige(p);
    const place = 0.4 * transit + 0.2 * avenue + 0.25 * capital + 0.15 * zone;
    let score = WEIGHTS.price * price + WEIGHTS.value * value + WEIGHTS.space * space + WEIGHTS.place * place;
    if (!p.expenses) score *= 0.92;
    if (!p.photos.length) score *= 0.95;
    if (p.temporary) score *= 0.85;

    // Los motivos, con cuanto pesa cada uno, para mostrar los mas fuertes.
    const reasons: [number, string][] = [];
    if (price >= 0.6) reasons.push([price * WEIGHTS.price, `Más barato que el ${Math.round(price * 100)} %`]);
    if (p.m2 && value >= 0.6) reasons.push([value * WEIGHTS.value, `${pesos(perM2(p)!)} el m², de los que más rinden`]);
    if (p.m2 && space >= 0.6) reasons.push([space * WEIGHTS.space, `${p.m2} m², más grande que el ${Math.round(space * 100)} %`]);
    const st = p.near?.station;
    if (st && transit >= 0.4) reasons.push([transit * 0.4 * WEIGHTS.place, `A ${cuadras(st.m)} ${STATION_LABEL[st.kind]} (${st.name})`]);
    const av = p.near?.avenue;
    if (av != null && avenue >= 0.6) reasons.push([avenue * 0.2 * WEIGHTS.place, av <= 40 ? "Sobre una avenida" : `A ${cuadras(av)} de una avenida`]);
    if (mixed && p.near?.capital) reasons.push([0.25 * WEIGHTS.place, "En Capital"]);
    if (zone >= 0.7 && areaValue.size > 1) reasons.push([zone * 0.15 * WEIGHTS.place, `${p.area}: de las zonas más cotizadas de la búsqueda`]);
    const why = reasons.sort((a, b) => b[0] - a[0]).map(([, w]) => w);
    return { p, score: Math.round(score * 100), why };
  });
  return picks.sort((a, b) => b.score - a.score || a.p.total - b.p.total);
}

/** La lista en el orden elegido: por total (como ya viene) o los recomendados primero. */
export const inOrder = (list: Priced[], sort: Query["sort"]): Priced[] => (sort === "best" ? recommend(list).map((x) => x.p) : list);
