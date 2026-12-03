// Que tiene cerca cada aviso, para los recomendados (shared/score.ts): la estacion de subte, premetro
// o tren mas cercana, a cuantos metros queda la avenida mas cercana y si esta en Capital. Las
// estaciones y las avenidas salen de OpenStreetMap (transit.data.json, scripts/transit.mjs); las
// avenidas son celdas de una grilla de ~80 m, asi que la distancia tiene esa precision: alcanza para
// contar cuadras.
import { inCapital } from "../shared/places.ts";
import type { Near, StationKind } from "../shared/types.ts";
import TRANSIT from "./transit.data.json" with { type: "json" };

export interface Transit {
  stations: [string, StationKind, number, number][];
  avenues: { south: number; west: number; cell: number; cols: number; cells: number[] };
}

/** Hasta donde se mira: estaciones a 2 km, avenidas a 1 km. */
const STATION_MAX = 2000;
const AVENUE_MAX = 1000;
const M_PER_DEG = 111_320;

/** Metros entre dos puntos (plano local: sobra a esta escala). */
export function meters(a: [number, number], b: [number, number]): number {
  const k = Math.cos((((a[0] + b[0]) / 2) * Math.PI) / 180);
  return Math.hypot((a[0] - b[0]) * M_PER_DEG, (a[1] - b[1]) * M_PER_DEG * k);
}

/** Lo que tiene cerca un punto, con estos datos (los de OpenStreetMap si no se dan otros). */
export function nearby(lat: number, lng: number, data: Transit = TRANSIT as Transit): Near {
  let station: Near["station"] = null;
  for (const [name, kind, sLat, sLng] of data.stations) {
    const m = meters([lat, lng], [sLat, sLng]);
    if (m <= STATION_MAX && (!station || m < station.m)) station = { name, kind, m: Math.round(m) };
  }
  return { station, avenue: avenueAt(lat, lng, data.avenues), capital: inCapital([lat, lng]) };
}

const sets = new WeakMap<Transit["avenues"], Set<number>>();

/** Metros hasta el centro de la celda de avenida mas cercana, menos media celda; null a mas de 1 km. */
function avenueAt(lat: number, lng: number, g: Transit["avenues"]): number | null {
  let cells = sets.get(g);
  if (!cells) sets.set(g, (cells = new Set(g.cells)));
  const row = Math.floor((lat - g.south) / g.cell);
  const col = Math.floor((lng - g.west) / g.cell);
  const half = (g.cell * M_PER_DEG * Math.cos((lat * Math.PI) / 180)) / 2;
  const reach = Math.ceil(AVENUE_MAX / (half * 2)) + 1;
  let best = Infinity;
  for (let k = 0; k <= reach; k++) {
    // Un anillo mas lejos ya no puede mejorar lo encontrado.
    if ((k - 1) * half * 2 > best) break;
    for (let r = row - k; r <= row + k; r++) {
      for (let c = col - k; c <= col + k; c++) {
        if (Math.max(Math.abs(r - row), Math.abs(c - col)) !== k || c < 0 || c >= g.cols || !cells.has(r * g.cols + c)) continue;
        const center: [number, number] = [g.south + (r + 0.5) * g.cell, g.west + (c + 0.5) * g.cell];
        best = Math.min(best, Math.max(0, meters([lat, lng], center) - half));
      }
    }
  }
  return best <= AVENUE_MAX ? Math.round(best) : null;
}
