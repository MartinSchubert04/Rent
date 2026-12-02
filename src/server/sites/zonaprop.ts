// Zonaprop: detras de Cloudflare, asi que se lee desde su propia pagina en el Chrome del servidor
// (browser.ts). Adentro de esa pagina: el barrio se pasa a su id con el autocompletado
// (/rplis-api/locations/suggestLocation, guardado 60 dias) y los avisos salen de /rplis-api/postings,
// la misma API que usa su listado, ordenados por precio. Cada aviso trae precio, expensas,
// coordenadas, ambientes, m² y fotos: no hace falta abrir cada uno.
import { DAY, cached } from "../cache.ts";
import { onSite } from "../browser.ts";
import { Unknown } from "../net.ts";
import { fold, place } from "../../shared/places.ts";
import { isTemporary } from "../../shared/filters.ts";
import type { Listing, Money } from "../../shared/types.ts";

const HOME = "https://www.zonaprop.com.ar/departamentos-alquiler.html";
const PAGES = 3;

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
  label: string;
}

const money = (p: ZPrice): Money | null => (p.amount > 0 ? { amount: p.amount, currency: p.currency === "USD" ? "USD" : "ARS" } : null);

/**
 * La ubicacion de Zonaprop que corresponde a un lugar: la de mismo nombre, y entre esas la del nivel
 * que corresponde (`C`: barrio de Capital o partido del GBA; `D`: zona o localidad), o la primera.
 */
export function pickLocation(list: ZLocation[], name: string, level: "C" | "D" | null = null): ZLocation | null {
  const same = list.filter((l) => fold(l.name) === fold(name));
  return same.find((l) => level && l.id.startsWith(`V1-${level}-`)) ?? same[0] ?? list[0] ?? null;
}

/** Que campo del pedido lleva el id: los barrios (V1-C) van en `city`, las zonas (V1-D) en `zone`. */
export function locationField(id: string): { city: string | null; zone: string | null } {
  const [, level, n] = id.match(/^V1-([A-Z])-(\d+)$/) ?? [];
  if (level === "D") return { city: null, zone: n };
  return { city: n ?? null, zone: null };
}

/** El pedido de una pagina; con `garage`, solo los que tienen cochera. */
export function body(locationId: string, rooms: { min: number; max: number | null } | null, page: number, garage = false) {
  return {
    q: null, direccion: null, moneda: "", preciomin: null, preciomax: null, services: "", general: "", searchbykeyword: "", amenidades: "",
    caracteristicasprop: null, comodidades: "", disposicion: null, roomType: "", outside: "", areaPrivativa: "", areaComun: "", multipleRets: "",
    tipoDePropiedad: "2", subtipoDePropiedad: null, tipoDeOperacion: "2", garages: garage ? "1" : null, antiguedad: null, expensasminimo: null, expensasmaximo: null,
    withoutguarantor: null, habitacionesminimo: 0, habitacionesmaximo: 0, ambientesminimo: rooms?.min ?? 0, ambientesmaximo: rooms ? (rooms.max ?? 0) : 0,
    banos: null, superficieCubierta: 1, idunidaddemedida: 1, metroscuadradomin: null, metroscuadradomax: null, tipoAnunciante: "ALL",
    grupoTipoDeMultimedia: "", publicacion: null, sort: "low_price", etapaDeDesarrollo: "", auctions: null, polygonApplied: null, idInmobiliaria: null,
    excludePostingContacted: "", banks: "", places: "", condominio: "", preTipoDeOperacion: "", pagina: page, province: null, valueZone: null,
    subZone: null, coordenates: null, ...locationField(locationId),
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

async function locationId(area: string): Promise<string | null> {
  const p = place(area);
  const name = p?.name ?? area;
  const level = p?.kind === "localidad" ? "D" : p?.kind === "partido" ? "C" : null;
  const loc = await cached(`zp:loc:${area}`, 60 * DAY, () =>
    onSite("zonaprop", HOME, async (tab) => {
      const list = await tab.evaluate(async (n: string) => {
        const r = await fetch(`/rplis-api/locations/suggestLocation?location_name=${encodeURIComponent(n)}&country_id=1&limit=10&suggestion_type=SEARCHABLE&selected=`);
        return r.ok ? ((await r.json()) as { id: string; name: string; label: string }[]) : [];
      }, name);
      return pickLocation(
        list.filter((l) => /^V1-[CD]-/.test(l.id)),
        name,
        level,
      );
    }),
  );
  return loc?.id ?? null;
}

/** Los avisos mas baratos de un barrio (hasta 3 paginas de 30). */
export async function zonaprop(area: string, rooms: { min: number; max: number | null } | null, garage = false): Promise<Listing[]> {
  const name = place(area)?.name ?? area;
  const id = await locationId(area);
  if (!id) throw new Unknown(name);
  return onSite("zonaprop", HOME, async (tab) => {
    const out: Listing[] = [];
    for (let n = 1; n <= PAGES; n++) {
      const json = await tab.evaluate(async (b: unknown) => {
        const r = await fetch("/rplis-api/postings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
        if (!r.ok) throw new Error(`Zonaprop respondió ${r.status}`);
        return r.json();
      }, body(id, rooms, n, garage));
      const got = parsePostings(json as { listPostings?: ZPosting[] }, name);
      out.push(...got);
      if (got.length < 30) break;
    }
    return out;
  });
}
