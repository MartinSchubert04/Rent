// Los lugares donde se puede buscar: los barrios de Capital (y las zonas que los sitios separan, como
// Palermo Soho o Belgrano R), a mano, verificados en cada sitio el 2026-12-02; y los partidos y
// localidades del Gran Buenos Aires, generados de la API de ubicaciones de MercadoLibre
// (places.data.json, scripts/places.mjs). Cada uno con su camino en MercadoLibre y su slug en
// Argenprop (null: ese sitio no lo tiene); Zonaprop se resuelve por nombre (sites/zonaprop.ts).

import BARRIOS from "./barrios.data.json" with { type: "json" };
import { inside, touched, type LatLng } from "./geo.ts";
import GBA from "./places.data.json" with { type: "json" };

export interface Place {
  id: string;
  name: string;
  /** Donde esta: el barrio grande de una zona (Palermo Soho → Palermo) o el partido de una localidad. */
  parent: string | null;
  kind: "barrio" | "partido" | "localidad";
  /** El camino en las URLs de MercadoLibre ("capital-federal/palermo", "bsas-gba-norte/san-isidro/martinez"). */
  ml: string;
  argenprop: string | null;
  /** Centro aproximado (solo GBA: los barrios de Capital tienen su contorno en barrios.data.json). */
  lat: number | null;
  lng: number | null;
}

const P = (id: string, name: string, parent: string | null = null, argenprop: string | null = id): Place => ({
  id,
  name,
  parent,
  kind: "barrio",
  ml: `capital-federal/${id}`,
  argenprop,
  lat: null,
  lng: null,
});

type Row = [string, string, string | null, string, string, number | null, number | null];

const CABA: Place[] = [
  P("agronomia", "Agronomía"),
  P("almagro", "Almagro"),
  P("balvanera", "Balvanera"),
  P("barracas", "Barracas"),
  P("barrio-norte", "Barrio Norte", "Recoleta"),
  P("belgrano", "Belgrano"),
  P("belgrano-barrancas", "Barrancas de Belgrano", "Belgrano"),
  P("belgrano-c", "Belgrano C", "Belgrano"),
  P("belgrano-chico", "Belgrano Chico", "Belgrano"),
  P("belgrano-r", "Belgrano R", "Belgrano"),
  P("boedo", "Boedo"),
  P("botanico", "Botánico", "Palermo"),
  P("caballito", "Caballito"),
  P("chacarita", "Chacarita"),
  P("coghlan", "Coghlan"),
  P("colegiales", "Colegiales"),
  P("congreso", "Congreso", "Balvanera"),
  P("constitucion", "Constitución"),
  P("flores", "Flores"),
  P("floresta", "Floresta"),
  P("la-boca", "La Boca", null, "boca"),
  P("las-canitas", "Las Cañitas", "Palermo"),
  P("liniers", "Liniers"),
  P("mataderos", "Mataderos"),
  P("monserrat", "Monserrat"),
  P("monte-castro", "Monte Castro"),
  P("nueva-pompeya", "Nueva Pompeya", null, "pompeya"),
  P("nunez", "Núñez"),
  P("once", "Once", "Balvanera"),
  P("palermo", "Palermo"),
  P("palermo-chico", "Palermo Chico", "Palermo"),
  P("palermo-hollywood", "Palermo Hollywood", "Palermo"),
  P("palermo-nuevo", "Palermo Nuevo", "Palermo"),
  P("palermo-soho", "Palermo Soho", "Palermo"),
  P("palermo-viejo", "Palermo Viejo", "Palermo"),
  P("parque-avellaneda", "Parque Avellaneda"),
  P("parque-centenario", "Parque Centenario", "Caballito"),
  P("parque-chacabuco", "Parque Chacabuco"),
  P("parque-chas", "Parque Chas"),
  P("parque-patricios", "Parque Patricios"),
  P("paternal", "La Paternal"),
  P("puerto-madero", "Puerto Madero"),
  P("recoleta", "Recoleta"),
  P("retiro", "Retiro"),
  P("saavedra", "Saavedra"),
  P("san-cristobal", "San Cristóbal"),
  P("san-nicolas", "San Nicolás"),
  P("san-telmo", "San Telmo"),
  P("santa-rita", "Santa Rita", null, null),
  P("velez-sarsfield", "Vélez Sarsfield"),
  P("versalles", "Versalles"),
  P("villa-crespo", "Villa Crespo"),
  P("villa-del-parque", "Villa del Parque"),
  P("villa-devoto", "Villa Devoto"),
  P("villa-gral-mitre", "Villa General Mitre", null, "villa-general-mitre"),
  P("villa-lugano", "Villa Lugano"),
  P("villa-luro", "Villa Luro"),
  P("villa-ortuzar", "Villa Ortúzar"),
  P("villa-pueyrredon", "Villa Pueyrredón"),
  P("villa-real", "Villa Real"),
  P("villa-riachuelo", "Villa Riachuelo"),
  P("villa-soldati", "Villa Soldati"),
  P("villa-urquiza", "Villa Urquiza"),
];

const OUTSIDE: Place[] = (GBA as Row[]).map(([id, name, parent, ml, argenprop, lat, lng]) => ({
  id,
  name,
  parent,
  kind: parent ? "localidad" : "partido",
  ml,
  argenprop,
  lat,
  lng,
}));

export const PLACES: Place[] = [...CABA, ...OUTSIDE];

const BY_ID = new Map(PLACES.map((p) => [p.id, p]));

export const place = (id: string) => BY_ID.get(id);

/** Sin tildes ni mayusculas, para buscar "nunez" o "Núñez" por igual. */
export const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** "Martínez, San Isidro" o "Palermo". */
export const placeLabel = (p: Place) => (p.kind === "localidad" ? `${p.name}, ${p.parent}` : p.name);

// Los lugares del GBA que cuentan para una zona dibujada: las localidades, y los partidos que no
// tienen localidades separadas (Caseros, Beccar).
const WITH_CHILDREN = new Set(OUTSIDE.flatMap((p) => (p.parent ? [p.parent] : [])));
const POINTS = OUTSIDE.filter((p) => p.lat != null && p.lng != null && (p.kind === "localidad" || !WITH_CHILDREN.has(p.name)));

/** Lado de la grilla con que se mide cuanto de la zona cae en cada lugar. */
const GRID = 24;

/**
 * Los lugares que toca una zona dibujada: los barrios de Capital cuyo contorno toca (barrios.data.json,
 * scripts/barrios.mjs) y las localidades del GBA cuyo centro cae adentro. Van de los que mas cubren
 * a los que apenas roza: se mide con una grilla de puntos adentro de la zona, cada uno del barrio
 * que lo contiene o, en el GBA, de la localidad de centro mas cercano.
 */
export function areasIn(zone: LatLng[]): string[] {
  const rings = BARRIOS as unknown as Record<string, LatLng[]>;
  const caba = touched(zone, rings);
  const gba = POINTS.filter((p) => inside([p.lat!, p.lng!], zone));
  const share = new Map<string, number>([...caba, ...gba.map((p) => p.id)].map((id) => [id, 0]));
  const lats = zone.map((p) => p[0]);
  const lngs = zone.map((p) => p[1]);
  const [s, n, w, e] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
  for (let i = 0; i < GRID; i++) {
    for (let j = 0; j < GRID; j++) {
      const pt: LatLng = [s + ((i + 0.5) * (n - s)) / GRID, w + ((j + 0.5) * (e - w)) / GRID];
      if (!inside(pt, zone)) continue;
      const own = caba.find((id) => inside(pt, rings[id]));
      const near = own ?? gba.reduce<Place | null>((b, p) => (!b || Math.hypot(p.lat! - pt[0], p.lng! - pt[1]) < Math.hypot(b.lat! - pt[0], b.lng! - pt[1]) ? p : b), null)?.id;
      if (near) share.set(near, share.get(near)! + 1);
    }
  }
  return [...share].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

/**
 * El contorno de un lugar de Capital: el de su barrio (Palermo Soho usa el de Palermo, que es el que
 * tienen los datos de la Ciudad). null para el GBA (lo busca el servidor: outlines.ts).
 */
export function barrioRing(id: string): LatLng[] | null {
  const p = place(id);
  if (!p || p.kind !== "barrio") return null;
  const rings = BARRIOS as unknown as Record<string, LatLng[]>;
  const parent = p.parent ? CABA.find((b) => b.name === p.parent && !b.parent) : null;
  return rings[id] ?? (parent ? (rings[parent.id] ?? null) : null);
}

const RINGS = Object.values(BARRIOS as unknown as Record<string, LatLng[]>);
const box = (r: LatLng[]) => [Math.min(...r.map((p) => p[0])), Math.max(...r.map((p) => p[0])), Math.min(...r.map((p) => p[1])), Math.max(...r.map((p) => p[1]))];
const BOXES = RINGS.map(box);

/** Si un punto cae en Capital (adentro de algun barrio). */
export function inCapital(pt: LatLng): boolean {
  return RINGS.some((r, i) => {
    const [s, n, w, e] = BOXES[i];
    return pt[0] >= s && pt[0] <= n && pt[1] >= w && pt[1] <= e && inside(pt, r);
  });
}

const RANK: Record<Place["kind"], number> = { barrio: 0, partido: 1, localidad: 2 };

/**
 * Los lugares que coinciden con el texto, los mejores primero: los que empiezan asi, despues los que
 * tienen una palabra que empieza asi, despues el resto; a igualdad, Capital, partidos y localidades.
 */
export function findPlaces(text: string): Place[] {
  const t = fold(text.trim());
  if (!t) return CABA;
  const score = (p: Place) => {
    const n = fold(p.name);
    if (n.startsWith(t)) return 0;
    if (n.includes(` ${t}`)) return 1;
    if (n.includes(t)) return 2;
    if (p.parent && fold(p.parent).includes(t)) return 3;
    return -1;
  };
  return PLACES.map((p) => ({ p, s: score(p) }))
    .filter((x) => x.s >= 0)
    .sort((a, b) => a.s - b.s || RANK[a.p.kind] - RANK[b.p.kind] || a.p.name.length - b.p.name.length)
    .map((x) => x.p);
}
