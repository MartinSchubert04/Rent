// Zonaprop: detras de Cloudflare, asi que se lee desde su propia pagina en el Chrome del servidor
// (browser.ts). Adentro de esa pagina: el barrio se pasa a su id con el autocompletado
// (/rplis-api/locations/suggestLocation, guardado 60 dias) y los avisos salen de /rplis-api/postings,
// la misma API que usa su listado, ordenados por precio. Una zona dibujada va entera como poligono
// (`coordenates`, lo mismo que manda su mapa al dibujar), sin pasar por los barrios: Zonaprop no
// tiene las mismas localidades que MercadoLibre. Cada aviso trae precio, expensas, coordenadas,
// ambientes, m² y fotos: no hace falta abrir cada uno.
import { DAY, cached } from "../cache.ts";
import { onSite } from "../browser.ts";
import { Unknown, sleep } from "../net.ts";
import { fold, place, type Place } from "../../shared/places.ts";
import { isTemporary } from "../../shared/filters.ts";
import type { LatLng } from "../../shared/geo.ts";
import type { Listing, Money } from "../../shared/types.ts";

const HOME = "https://www.zonaprop.com.ar/departamentos-alquiler.html";
/** Hasta 10 paginas de 30: los 300 mas baratos de cada lugar o zona. */
const PAGES = 10;
/** Pausa entre paginas, y antes de reintentar una que fallo (ms). */
const PAUSE = 400;
const RETRY = 2500;

/** Lugares que Zonaprop llama distinto (y Barrancas de Belgrano, que no separa de Belgrano). */
const NAMES: Record<string, string> = { "nueva-pompeya": "Pompeya", "belgrano-barrancas": "Belgrano" };

interface ZPrice {
  amount: number;
  currency: string;
}

interface ZPosting {
  postingId: string;
  title: string;
  url: string;
  generatedTitle?: string;
  priceOperationTypes: { operationType: { operationTypeId: string }; prices: ZPrice[] }[];
  expenses: { amount: number; currency: string } | null;
  postingLocation: {
    address?: { name?: string } | null;
    location?: { name?: string } | null;
    postingGeolocation?: { geolocation?: { latitude: number; longitude: number } } | null;
  };
  mainFeatures?: Record<string, { label: string; value: string | null }>;
  visiblePictures?: { pictures?: { url730x532?: string; url360x266?: string }[] };
}

export interface ZLocation {
  id: string;
  name: string;
  /** Donde esta: "Villa Ballester, General San Martín, GBA Norte", "Botánico, Palermo, CABA". */
  labelSuggest: string;
}

const money = (p: ZPrice): Money | null => (p.amount > 0 ? { amount: p.amount, currency: p.currency === "USD" ? "USD" : "ARS" } : null);

/** El texto que tiene que estar en el `labelSuggest` de su ubicacion: CABA, su partido o GBA. */
export function region(p: Place): string {
  if (p.kind === "barrio") return "CABA";
  return p.parent ?? "GBA";
}

/**
 * La ubicacion de Zonaprop que corresponde a un lugar: solo entre las de su region (una "Nueva
 * Pompeya" de Mar del Plata no sirve); la de mismo nombre, o si no hay, la que termina igual ("Villa
 * Santa Rita" por Santa Rita); entre esas, la del nivel que corresponde (`C`: barrio de Capital o
 * partido; `D`: zona o localidad). null si no hay ninguna: Zonaprop no tiene ese lugar.
 */
export function pickLocation(list: ZLocation[], name: string, where: string, level: "C" | "D" | null = null): ZLocation | null {
  const n = fold(name);
  const here = list.filter((l) => fold(l.labelSuggest).includes(fold(where)));
  const same = here.filter((l) => fold(l.name) === n);
  const ends = here.filter((l) => fold(l.name).endsWith(` ${n}`) || n.endsWith(` ${fold(l.name)}`));
  const pool = same.length ? same : ends;
  return pool.find((l) => level && l.id.startsWith(`V1-${level}-`)) ?? pool[0] ?? null;
}

/** Que campo del pedido lleva el id: los barrios (V1-C) van en `city`, las zonas (V1-D) en `zone`. */
export function locationField(id: string): { city: string | null; zone: string | null } {
  const [, level, n] = id.match(/^V1-([A-Z])-(\d+)$/) ?? [];
  if (level === "D") return { city: null, zone: n };
  return { city: n ?? null, zone: null };
}

/** Un poligono como lo manda el mapa de Zonaprop: "lat lng,lat lng,...", cerrado. */
export const polygon = (zone: LatLng[]) => [...zone, zone[0]].map(([lat, lng]) => `${lat} ${lng}`).join(",");

/**
 * El pedido de una pagina, para una ubicacion (su id) o una zona dibujada; con `garage`, solo los
 * que tienen cochera.
 */
export function body(where: string | LatLng[], rooms: { min: number; max: number | null } | null, page: number, garage = false) {
  const place = typeof where === "string" ? { ...locationField(where), coordenates: null } : { city: null, zone: null, coordenates: polygon(where) };
  return {
    q: null, direccion: null, moneda: "", preciomin: null, preciomax: null, services: "", general: "", searchbykeyword: "", amenidades: "",
    caracteristicasprop: null, comodidades: "", disposicion: null, roomType: "", outside: "", areaPrivativa: "", areaComun: "", multipleRets: "",
    tipoDePropiedad: "2", subtipoDePropiedad: null, tipoDeOperacion: "2", garages: garage ? "1" : null, antiguedad: null, expensasminimo: null, expensasmaximo: null,
    withoutguarantor: null, habitacionesminimo: 0, habitacionesmaximo: 0, ambientesminimo: rooms?.min ?? 0, ambientesmaximo: rooms ? (rooms.max ?? 0) : 0,
    banos: null, superficieCubierta: 1, idunidaddemedida: 1, metroscuadradomin: null, metroscuadradomax: null, tipoAnunciante: "ALL",
    grupoTipoDeMultimedia: "", publicacion: null, sort: "low_price", etapaDeDesarrollo: "", auctions: null, polygonApplied: null, idInmobiliaria: null,
    excludePostingContacted: "", banks: "", places: "", condominio: "", preTipoDeOperacion: "", pagina: page, province: null, valueZone: null,
    subZone: null, ...place,
  };
}

const feature = (p: ZPosting, re: RegExp) => {
  const f = Object.values(p.mainFeatures ?? {}).find((x) => re.test(x.label));
  const n = Number(f?.value);
  return f && Number.isFinite(n) && n > 0 ? n : null;
};

export function parsePostings(json: { listPostings?: ZPosting[] }, areaName: string): Listing[] {
  return (json.listPostings ?? []).flatMap((p): Listing[] => {
    const op = p.priceOperationTypes.find((o) => o.operationType.operationTypeId === "2") ?? p.priceOperationTypes[0];
    const rent = op && op.prices[0] ? money(op.prices[0]) : null;
    if (!rent) return [];
    const geo = p.postingLocation.postingGeolocation?.geolocation;
    return [
      {
        id: `zonaprop:${p.postingId}`,
        site: "zonaprop",
        url: `https://www.zonaprop.com.ar${p.url}`,
        title: p.title,
        address: p.postingLocation.address?.name?.trim() ?? "",
        area: p.postingLocation.location?.name ?? areaName,
        lat: geo?.latitude ?? null,
        lng: geo?.longitude ?? null,
        rent,
        expenses: p.expenses ? money(p.expenses) : null,
        extras: [],
        rooms: feature(p, /^ambiente/i),
        bedrooms: feature(p, /^dormitorio/i),
        bathrooms: feature(p, /^baño/i),
        m2: feature(p, /cubierta/i) ?? feature(p, /total/i),
        photos: (p.visiblePictures?.pictures ?? []).slice(0, 4).flatMap((x) => (x.url360x266 ? [x.url360x266] : [])),
        temporary: isTemporary(`${p.title} ${p.url}`),
      },
    ];
  });
}

/** Las ubicaciones que sugiere Zonaprop para un nombre (solo barrios, partidos y localidades). */
const suggest = (name: string) =>
  onSite("zonaprop", HOME, async (tab) => {
    const list = await tab.evaluate(async (n: string) => {
      const r = await fetch(`/rplis-api/locations/suggestLocation?location_name=${encodeURIComponent(n)}&country_id=1&limit=10&suggestion_type=SEARCHABLE&selected=`);
      return r.ok ? ((await r.json()) as ZLocation[]) : [];
    }, name);
    return list.filter((l) => /^V1-[CD]-/.test(l.id) && typeof l.labelSuggest === "string");
  });

async function locationId(area: string): Promise<string | null> {
  const p = place(area);
  if (!p) return null;
  const level = p.kind === "localidad" ? "D" : p.kind === "partido" ? "C" : null;
  const loc = await cached(`zp:place:${area}`, 60 * DAY, async () => {
    // Sin "Villa" tambien: Zonaprop dice "San Andrés" donde MercadoLibre dice "Villa San Andrés".
    const names = [...new Set([NAMES[area] ?? p.name, p.name.replace(/^Villa /i, "")])];
    for (const name of names) {
      const hit = pickLocation(await suggest(name), name, region(p), level);
      if (hit) return hit;
    }
    return null;
  });
  return loc?.id ?? null;
}

/**
 * Hasta PAGES paginas del pedido, del mas barato al mas caro, con una pausa corta entre una y otra.
 * Zonaprop a veces responde 500 de pasada: una pagina que falla se reintenta una vez; si vuelve a
 * fallar despues de la primera, quedan las que ya llegaron.
 */
function postings(where: string | LatLng[], rooms: { min: number; max: number | null } | null, garage: boolean, name: string): Promise<Listing[]> {
  return onSite("zonaprop", HOME, async (tab) => {
    const page = (n: number) =>
      tab.evaluate(async (b: unknown) => {
        const r = await fetch("/rplis-api/postings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
        if (!r.ok) throw new Error(`Zonaprop respondió ${r.status}`);
        return r.json();
      }, body(where, rooms, n, garage)) as Promise<{ listPostings?: ZPosting[]; paging?: { totalPages?: number } }>;
    const twice = async (n: number) => {
      try {
        return await page(n);
      } catch {
        await sleep(RETRY);
        return page(n);
      }
    };
    const out: Listing[] = [];
    for (let n = 1; n <= PAGES; n++) {
      if (n > 1) await sleep(PAUSE);
      let json;
      try {
        json = await twice(n);
      } catch (e) {
        if (n === 1) throw e;
        break;
      }
      out.push(...parsePostings(json, name));
      if (n >= (json.paging?.totalPages ?? PAGES) || (json.listPostings ?? []).length < 30) break;
    }
    return out;
  });
}

/** Los avisos mas baratos de un barrio o localidad. */
export async function zonaprop(area: string, rooms: { min: number; max: number | null } | null, garage = false): Promise<Listing[]> {
  const name = place(area)?.name ?? area;
  const id = await locationId(area);
  if (!id) throw new Unknown(name);
  return postings(id, rooms, garage, name);
}

/** Los avisos mas baratos adentro de una zona dibujada, pidiendola como poligono. */
export const zonapropZone = (zone: LatLng[], rooms: { min: number; max: number | null } | null, garage = false): Promise<Listing[]> =>
  postings(zone, rooms, garage, "");
