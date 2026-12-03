// MercadoLibre Inmuebles: responde a pedidos HTTP comunes. La vista de mapa de la busqueda
// (_DisplayType_M) trae 100 avisos por pagina con coordenadas, foto, precio, ambientes y m²,
// ordenados por precio (_OrderId_PRICE). Las expensas y la direccion no estan en la busqueda: salen
// de la pagina de cada aviso, que se pide solo para los mas baratos y se guarda 14 dias.
import { DAY, cached } from "../cache.ts";
import { isTemporary } from "../../shared/filters.ts";
import { inside, type LatLng } from "../../shared/geo.ts";
import { parsePrice } from "../../shared/money.ts";
import { place } from "../../shared/places.ts";
import type { Listing, Money } from "../../shared/types.ts";
import { getText, pool, serial } from "../net.ts";
import { jsonAt } from "./json.ts";

const BASE = "https://inmuebles.mercadolibre.com.ar/departamentos/alquiler";
/** Avisos por barrio a los que se les buscan las expensas (los mas baratos). */
const DETAILS = 60;
const queue = serial(400);

/** El tramo de ambientes de la URL: "2-ambientes", "2-a-3-ambientes", "mas-de-3-ambientes". */
export function roomsSegment(r: { min: number; max: number | null } | null): string {
  if (!r) return "";
  if (r.max == null) return r.min <= 1 ? "" : `mas-de-${r.min}-ambientes/`;
  if (r.min === r.max) return r.min === 1 ? "1-ambiente/" : `${r.min}-ambientes/`;
  return `${r.min}-a-${r.max}-ambientes/`;
}

/**
 * `path`: el camino del lugar en MercadoLibre ("capital-federal/palermo", "bsas-gba-norte/san-isidro/martinez").
 * Con `garage`, solo los que tienen una cochera o mas (las tarjetas no lo dicen).
 */
export const searchUrl = (path: string, rooms: { min: number; max: number | null } | null, garage = false) =>
  `${BASE}/${roomsSegment(rooms)}${path}/_OrderId_PRICE_DisplayType_M${garage ? "_PARKING*LOTS_1-*" : ""}`;

export const photoUrl = (id: string) => `https://http2.mlstatic.com/D_NQ_NP_${id}-O.webp`;

interface Card {
  polycard: {
    metadata: { id: string; url: string; latitude?: string; longitude?: string };
    pictures?: { pictures?: { id: string }[] };
    components: { type: string; title?: { text: string }; price?: { current_price: { value: number; currency: string } }; attributes_list?: { texts: string[] } }[];
  };
}

const numIn = (texts: string[], re: RegExp) => {
  const t = texts.find((x) => re.test(x));
  const n = t?.match(/\d+(?:[.,]\d+)?/);
  return n ? Number(n[0].replace(",", ".")) : null;
};

/** Los avisos de una pagina de busqueda (vista de mapa), sin expensas todavia. */
export function parseSearch(html: string, areaName: string): Listing[] {
  const i = html.indexOf('"results":[{"id":"POLYCARD"');
  if (i < 0) return [];
  const cards = jsonAt<Card[]>(html, i + '"results":'.length);
  return cards.flatMap((c): Listing[] => {
    const m = c.polycard.metadata;
    const get = (t: string) => c.polycard.components.find((x) => x.type === t);
    const p = get("price")?.price?.current_price;
    if (!p || (p.currency !== "ARS" && p.currency !== "USD")) return [];
    const title = get("title")?.title?.text ?? "";
    const attrs = get("attributes_list")?.attributes_list?.texts ?? [];
    const lat = Number(m.latitude);
    const lng = Number(m.longitude);
    return [
      {
        id: `mercadolibre:${m.id}`,
        site: "mercadolibre",
        url: `https://${m.url.replace(/^https?:\/\//, "")}`,
        title,
        address: "",
        area: areaName,
        lat: m.latitude && Number.isFinite(lat) ? lat : null,
        lng: m.longitude && Number.isFinite(lng) ? lng : null,
        rent: { amount: p.value, currency: p.currency },
        expenses: null,
        extras: [],
        rooms: numIn(attrs, /amb/i),
        bedrooms: numIn(attrs, /dorm/i),
        bathrooms: numIn(attrs, /baño/i),
        m2: numIn(attrs, /m²/),
        photos: (c.polycard.pictures?.pictures ?? []).slice(0, 4).map((x) => photoUrl(x.id)),
        temporary: isTemporary(title),
      },
    ];
  });
}

export interface ItemInfo {
  expenses: Money | null;
  address: string;
}

/** De la pagina de un aviso: las expensas ("330.000 ARS") y la direccion. */
export function parseItem(html: string): ItemInfo {
  const e = html.match(/\{"id":"Expensas","text":"([^"]+)"\}/)?.[1];
  const a = html.match(/"id":"LOCATION_RE"[^}]*\},"title":\{"text":"([^"]+)"/)?.[1] ?? "";
  const expenses = e ? parsePrice(e.replace(/ARS/, "$").replace(/USD/, "USD ")) : null;
  const address = a
    .replace(/\s+/g, " ")
    .replace(/(, (Capital Federal|Bs\.As\. G\.B\.A\. (Norte|Sur|Oeste)))+$/, "")
    .trim();
  return { expenses, address };
}

async function item(l: Listing): Promise<Listing> {
  const info = await cached(`ml:item:${l.id}`, 14 * DAY, async () => parseItem(await queue(() => getText(l.url))));
  return { ...l, expenses: info.expenses, address: info.address || l.address };
}

/**
 * Los avisos mas baratos de un lugar, con expensas y direccion. Con una zona dibujada, solo los que
 * caen adentro (el listado ya trae las coordenadas): un lugar que la zona apenas roza no abre avisos
 * de afuera.
 */
export async function mercadolibre(area: string, rooms: { min: number; max: number | null } | null, garage = false, zone: LatLng[] | null = null): Promise<Listing[]> {
  const p = place(area);
  if (!p) return [];
  const html = await queue(() => getText(searchUrl(p.ml, rooms, garage)));
  const all = parseSearch(html, p.name);
  const found = (zone ? all.filter((l) => l.lat != null && l.lng != null && inside([l.lat, l.lng], zone)) : all).slice(0, DETAILS);
  return pool(found, 3, (l) => item(l).catch(() => l));
}
