// Geometria del mapa, sin Leaflet: que pines muestran su precio sin pisarse (los mas baratos primero;
// el resto queda como un punto) y que zona encuadrar sin que un aviso mal ubicado aleje todo.

export interface Box {
  id: string;
  /** Centro del pin en pixeles de la pantalla. */
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Los pines que llevan etiqueta: en el orden dado (del mas barato al mas caro), uno entra si no pisa
 * a ninguno de los que ya entraron. `keep` (el elegido) entra siempre, primero.
 */
export function declutter(boxes: Box[], keep: string | null = null, gap = 2): Set<string> {
  const order = keep ? [...boxes.filter((b) => b.id === keep), ...boxes.filter((b) => b.id !== keep)] : boxes;
  const placed: Box[] = [];
  const out = new Set<string>();
  for (const b of order) {
    const hit = placed.some((o) => Math.abs(o.x - b.x) * 2 < o.w + b.w + gap * 2 && Math.abs(o.y - b.y) * 2 < o.h + b.h + gap * 2);
    if (hit) continue;
    placed.push(b);
    out.add(b.id);
  }
  return out;
}

/**
 * La caja que encuadra la mayoria de los puntos: del percentil 5 al 95 en cada eje (con 10 puntos o
 * menos, todos). Un aviso con coordenadas de otro barrio no aleja el mapa.
 */
export function core(points: [number, number][]): [[number, number], [number, number]] | null {
  if (!points.length) return null;
  const cut = points.length > 10 ? 0.05 : 0;
  const range = (vals: number[]) => {
    const s = [...vals].sort((a, b) => a - b);
    const i = Math.floor(s.length * cut);
    return [s[i], s[s.length - 1 - i]];
  };
  const [lat0, lat1] = range(points.map((p) => p[0]));
  const [lng0, lng1] = range(points.map((p) => p[1]));
  return [
    [lat0, lng0],
    [lat1, lng1],
  ];
}

/** El ancho aproximado de una etiqueta de precio ("850k") en pixeles, para no medir el DOM. */
export const labelWidth = (text: string) => 18 + text.length * 7.2;
