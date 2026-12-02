// Geometria del mapa, sin Leaflet: que pines muestran su precio sin pisarse (los mas baratos primero;
// el resto queda como un punto), que zona encuadrar sin que un aviso mal ubicado aleje todo, y la
// zona dibujada: simplificarla, que avisos caen adentro y que barrios toca.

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

export type LatLng = [number, number];

/**
 * Douglas-Peucker: saca los puntos que se apartan menos que `tol` de la linea entre sus vecinos. Un
 * anillo cerrado (primer punto = ultimo) se parte en su punto mas lejano.
 */
export function simplify(pts: LatLng[], tol: number): LatLng[] {
  if (pts.length < 3) return pts;
  const a = pts[0];
  const b = pts[pts.length - 1];
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  let far = 0;
  let at = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const [x, y] = pts[i];
    const d = len ? Math.abs(dy * x - dx * y + b[0] * a[1] - b[1] * a[0]) / len : Math.hypot(x - a[0], y - a[1]);
    if (d > far) [far, at] = [d, i];
  }
  if (far <= tol) return [a, b];
  return [...simplify(pts.slice(0, at + 1), tol).slice(0, -1), ...simplify(pts.slice(at), tol)];
}

/** Si el punto cae adentro del poligono (par/impar de cruces). */
export function inside([lat, lng]: LatLng, poly: LatLng[]): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ai, bi] = poly[i];
    const [aj, bj] = poly[j];
    if (bi > lng !== bj > lng && lat < ((aj - ai) * (lng - bi)) / (bj - bi) + ai) hit = !hit;
  }
  return hit;
}

const cross = (o: LatLng, a: LatLng, b: LatLng) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

function segmentsCross(p: LatLng, q: LatLng, r: LatLng, s: LatLng): boolean {
  const d1 = cross(r, s, p);
  const d2 = cross(r, s, q);
  const d3 = cross(p, q, r);
  const d4 = cross(p, q, s);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

/** Si dos poligonos se tocan: uno tiene un vertice adentro del otro, o se cruzan sus bordes. */
export function overlaps(a: LatLng[], b: LatLng[]): boolean {
  if (a.some((p) => inside(p, b)) || b.some((p) => inside(p, a))) return true;
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < b.length; j++) {
      if (segmentsCross(a[i], a[(i + 1) % a.length], b[j], b[(j + 1) % b.length])) return true;
    }
  }
  return false;
}

/** Los ids de las areas (contornos por id) que toca la zona, en el orden en que vienen. */
export function touched(zone: LatLng[], areas: Record<string, LatLng[]>): string[] {
  return Object.entries(areas)
    .filter(([, ring]) => overlaps(zone, ring))
    .map(([id]) => id);
}
