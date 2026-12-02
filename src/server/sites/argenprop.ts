// Argenprop: tiene un desafio automatico de AWS, asi que se lee desde su pagina en el Chrome del
// servidor (browser.ts). Adentro de esa pagina se piden las paginas del listado ordenado por precio
// (/departamentos/alquiler/<barrio>/[2-ambientes/]orden-menorprecio?pagina-N) y se leen sus tarjetas:
// precio y moneda (los data-precio/data-moneda del boton de contacto), expensas, ambientes, m²,
// fotos. La ubicacion no esta en el listado: sale del mapa de la ficha de cada aviso
// (data-latitude="-34,56576"), que se pide solo para los mas baratos y se guarda 14 dias.
import { DAY, get, set } from "../cache.ts";
import { onSite } from "../browser.ts";
import { Unknown } from "../net.ts";
import { isTemporary } from "../../shared/filters.ts";
import { parsePrice } from "../../shared/money.ts";
import { place } from "../../shared/places.ts";
import type { Listing, Money } from "../../shared/types.ts";

const ORIGIN = "https://www.argenprop.com";
const PAGES = 3;

/** Lo que se lee de cada tarjeta adentro de la pagina (extractCards). */
export interface RawCard {
  id: string;
  href: string;
  title: string;
  info: string;
  address: string;
  currency: string;
  price: string;
  priceText: string;
  expenses: string;
  features: string[];
  photos: string[];
}

/** Corre ADENTRO de la pagina de Argenprop (se serializa): las tarjetas de un HTML del listado. */
export function extractCards(html: string): RawCard[] {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const text = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
  return [...doc.querySelectorAll(".listing__item")].map((item) => {
    const contact = item.querySelector("[data-moneda][data-precio]");
    return {
      id: item.id,
      href: item.querySelector("a[href]")?.getAttribute("href") ?? "",
      title: text(item.querySelector(".card__title")),
      info: text(item.querySelector(".card__info")).slice(0, 300),
      address: text(item.querySelector(".card__address")),
      currency: contact?.getAttribute("data-moneda") ?? "",
      price: contact?.getAttribute("data-precio") ?? "",
      priceText: text(item.querySelector(".card__price")),
      expenses: text(item.querySelector(".card__expenses")),
      features: [...item.querySelectorAll(".card__main-features li span")].map(text),
      photos: [...item.querySelectorAll(".card__photos img")].map((i) => i.getAttribute("data-src") || i.getAttribute("src") || "").filter((s) => s.startsWith("http")),
    };
  });
}

const numIn = (features: string[], re: RegExp) => {
  const t = features.find((x) => re.test(x));
  if (!t) return null;
  if (/monoam/i.test(t)) return 1;
  const n = t.match(/\d+(?:[.,]\d+)?/);
  return n ? Number(n[0].replace(",", ".")) : null;
};

export function parseCards(cards: RawCard[], areaName: string): Listing[] {
  return cards.flatMap((c): Listing[] => {
    const amount = Number(c.price);
    const currency = c.currency === "ARS" || c.currency === "USD" ? c.currency : null;
    const rent: Money | null = amount > 0 && currency ? { amount, currency } : parsePrice(c.priceText);
    if (!rent || !c.id || !c.href) return [];
    const parts = c.address.split(",").map((s) => s.trim());
    return [
      {
        id: `argenprop:${c.id}`,
        site: "argenprop",
        url: `${ORIGIN}${c.href}`,
        title: c.title,
        address: parts.length > 1 ? parts.slice(0, -1).join(", ") : c.address,
        area: parts.length > 1 ? parts.at(-1)! : areaName,
        lat: null,
        lng: null,
        rent,
        expenses: c.expenses ? parsePrice(c.expenses) : null,
        extras: [],
        rooms: numIn(c.features, /amb|monoam/i),
        bedrooms: numIn(c.features, /dorm/i),
        bathrooms: numIn(c.features, /baño/i),
        m2: numIn(c.features, /m²/),
        photos: c.photos.slice(0, 4),
        temporary: isTemporary(`${c.title} ${c.info}`),
      },
    ];
  });
}

/** De la ficha de un aviso: las coordenadas del mapa (vienen con coma decimal). */
export function parseCoords(html: string): { lat: number; lng: number } | null {
  const lat = html.match(/data-latitude="(-?\d+[,.]\d+)"/)?.[1];
  const lng = html.match(/data-longitude="(-?\d+[,.]\d+)"/)?.[1];
  if (!lat || !lng) return null;
  return { lat: Number(lat.replace(",", ".")), lng: Number(lng.replace(",", ".")) };
}

/** El tramo de ambientes de la URL; Argenprop filtra un valor a la vez. */
export function roomsPath(r: { min: number; max: number | null } | null): string {
  if (!r || r.min !== r.max) return "";
  return r.min === 1 ? "monoambiente/" : `${r.min}-ambientes/`;
}

/** Con `garage`, solo los que tienen cochera (/con-cochera/). */
export const listUrl = (slug: string, rooms: { min: number; max: number | null } | null, page: number, garage = false) =>
  `/departamentos/alquiler/${slug}/${roomsPath(rooms)}${garage ? "con-cochera/" : ""}orden-menorprecio${page > 1 ? `?pagina-${page}` : ""}`;

/** Los avisos mas baratos de un barrio (hasta 3 paginas de 20), con su ubicacion. */
export async function argenprop(area: string, rooms: { min: number; max: number | null } | null, garage = false): Promise<Listing[]> {
  const p = place(area);
  if (!p?.argenprop) return [];
  const slug = p.argenprop;
  const first = `${ORIGIN}${listUrl(slug, rooms, 1, garage)}`;
  return onSite("argenprop", first, async (tab) => {
    const found: Listing[] = [];
    for (let n = 1; n <= PAGES; n++) {
      // 404: Argenprop no tiene ese lugar (o no hay mas paginas).
      const html = await tab.evaluate(async (url: string) => {
        const r = await fetch(url);
        if (r.status === 404) return null;
        if (r.status !== 200) throw new Error(`Argenprop respondió ${r.status}`);
        return r.text();
      }, listUrl(slug, rooms, n, garage));
      if (html == null) {
        if (n === 1) throw new Unknown(p.name);
        break;
      }
      const cards = await tab.evaluate(extractCards, html);
      if (n === 1 && !cards.length) throw new Error("no devolvió avisos (puede estar pidiendo verificación)");
      const got = parseCards(cards, p.name);
      found.push(...got);
      if (got.length < 15) break;
    }
    for (const l of found) {
      const key = `ap:geo:${l.id}`;
      let geo = get<{ lat: number; lng: number } | null>(key, 14 * DAY);
      if (geo === undefined) {
        const html = await tab
          .evaluate(async (url: string) => {
            const r = await fetch(url);
            return r.ok ? r.text() : "";
          }, l.url.replace(ORIGIN, ""))
          .catch(() => "");
        geo = parseCoords(html);
        if (html) set(key, geo);
        await new Promise((r) => setTimeout(r, 250));
      }
      if (geo) Object.assign(l, geo);
    }
    return found;
  });
}
