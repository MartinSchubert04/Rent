// Los adaptadores de cada sitio contra respuestas reales recortadas (fixtures/), sin red: si un
// sitio cambia su formato, estos tests dicen cual y que campo.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseDolarApi } from "../fx.ts";
import { listUrl, parseCards, parseCoords, roomsPath, type RawCard } from "./argenprop.ts";
import { jsonAt } from "./json.ts";
import { parseItem, parseSearch, roomsSegment, searchUrl } from "./mercadolibre.ts";
import { place } from "../../shared/places.ts";
import { explain } from "../search.ts";
import { body, locationField, parsePostings, pickLocation, region } from "./zonaprop.ts";

const fixture = (name: string) => readFileSync(join(import.meta.dirname, "fixtures", name), "utf8");

describe("jsonAt", () => {
  it("corta el JSON balanceado, respetando strings con llaves y comillas escapadas", () => {
    const text = 'x = {"a":"}{\\"","b":[1,{"c":2}]}; resto';
    expect(jsonAt(text, 4)).toEqual({ a: '}{"', b: [1, { c: 2 }] });
  });
});

describe("MercadoLibre", () => {
  it("lee la pagina de busqueda: precio, moneda, ambientes, m², coordenadas y foto", () => {
    const list = parseSearch(fixture("ml-search.html"), "Palermo");
    expect(list).toHaveLength(3);
    const [a, , usd] = list;
    expect(a).toMatchObject({
      id: "mercadolibre:MLA4253951266",
      site: "mercadolibre",
      rent: { amount: 1_300_000, currency: "ARS" },
      rooms: 2,
      m2: 40,
      area: "Palermo",
      expenses: null,
    });
    expect(a.lat).toBeCloseTo(-34.5885, 3);
    expect(a.url).toMatch(/^https:\/\/departamento\.mercadolibre\.com\.ar\/MLA-4253951266/);
    expect(a.photos[0]).toMatch(/^https:\/\/http2\.mlstatic\.com\/D_NQ_NP_.+-O\.webp$/);
    expect(usd.rent).toEqual({ amount: 850, currency: "USD" });
  });

  it("lee las expensas y la direccion del aviso", () => {
    expect(parseItem(fixture("ml-item.html"))).toEqual({
      expenses: { amount: 330_000, currency: "ARS" },
      address: "Juncal Al 4500, Palermo",
    });
  });

  it("arma la URL de busqueda con los ambientes", () => {
    expect(roomsSegment(null)).toBe("");
    expect(roomsSegment({ min: 1, max: 1 })).toBe("1-ambiente/");
    expect(roomsSegment({ min: 3, max: null })).toBe("mas-de-3-ambientes/");
    expect(searchUrl("capital-federal/palermo", { min: 2, max: 3 })).toBe(
      "https://inmuebles.mercadolibre.com.ar/departamentos/alquiler/2-a-3-ambientes/capital-federal/palermo/_OrderId_PRICE_DisplayType_M",
    );
    expect(searchUrl("capital-federal/palermo", null, true)).toBe(
      "https://inmuebles.mercadolibre.com.ar/departamentos/alquiler/capital-federal/palermo/_OrderId_PRICE_DisplayType_M_PARKING*LOTS_1-*",
    );
  });
});

describe("Zonaprop", () => {
  it("lee los avisos: moneda, expensas en 0 como no informadas, temporarios, sin ubicacion", () => {
    const list = parsePostings(JSON.parse(fixture("zonaprop-postings.json")), "Palermo");
    expect(list).toHaveLength(3);
    const [usd, temp] = list;
    expect(usd).toMatchObject({ id: "zonaprop:60765364", rent: { amount: 60, currency: "USD" }, expenses: null, rooms: 1, m2: 32, area: "Palermo Viejo" });
    expect(usd.lat).toBeCloseTo(-34.5966, 3);
    expect(usd.photos.length).toBeGreaterThan(0);
    expect(temp).toMatchObject({ temporary: true, lat: null, lng: null, rent: { amount: 75_000, currency: "ARS" } });
  });

  it("elige la ubicacion por nombre, en su region, y la pone en el campo que corresponde", () => {
    const list = [
      { id: "V1-D-1", name: "Palermo Soho", labelSuggest: "Palermo Soho, Palermo, CABA" },
      { id: "V1-C-4", name: "Palermo", labelSuggest: "Palermo, CABA" },
    ];
    expect(pickLocation(list, "palermo", "CABA")?.id).toBe("V1-C-4");
    const twins = [
      { id: "V1-D-1005059", name: "San Isidro", labelSuggest: "San Isidro, San Isidro, GBA Norte" },
      { id: "V1-C-1005056", name: "San Isidro", labelSuggest: "San Isidro, GBA Norte" },
    ];
    expect(pickLocation(twins, "San Isidro", "GBA", "C")?.id).toBe("V1-C-1005056");
    expect(pickLocation(twins, "San Isidro", "San Isidro", "D")?.id).toBe("V1-D-1005059");
    // La Nueva Pompeya de Mar del Plata no es la de Capital; Santa Rita es "Villa Santa Rita".
    const pompeya = [{ id: "V1-D-1198785", name: "Nueva Pompeya", labelSuggest: "Nueva Pompeya, Mar del Plata, Buenos Aires Costa Atlántica" }];
    expect(pickLocation(pompeya, "Nueva Pompeya", "CABA")).toBeNull();
    const rita = [
      { id: "V1-D-1013355", name: "Santa Rita", labelSuggest: "Santa Rita, San Vicente, GBA Sur" },
      { id: "V1-C-1003664", name: "Villa Santa Rita", labelSuggest: "Villa Santa Rita, CABA" },
    ];
    expect(pickLocation(rita, "Santa Rita", "CABA")?.id).toBe("V1-C-1003664");
    expect(region(place("villa-crespo")!)).toBe("CABA");
    expect(region(place("general-san-martin/villa-maipu")!)).toBe("General San Martín");
    expect(locationField("V1-C-4")).toEqual({ city: "4", zone: null });
    expect(locationField("V1-D-1003693")).toEqual({ city: null, zone: "1003693" });
    expect(body("V1-C-4", { min: 2, max: 2 }, 3)).toMatchObject({ pagina: 3, tipoDeOperacion: "2", city: "4", garages: null, coordenates: null });
    expect(body("V1-C-4", null, 1, true)).toMatchObject({ garages: "1" });
    expect(body([[-34.55, -58.55], [-34.55, -58.51], [-34.59, -58.51]], null, 1)).toMatchObject({
      city: null,
      zone: null,
      coordenates: "-34.55 -58.55,-34.55 -58.51,-34.59 -58.51,-34.55 -58.55",
    });
  });
});

describe("Argenprop", () => {
  it("lee las tarjetas del listado: precio, expensas, monoambiente, direccion y barrio", () => {
    const list = parseCards(JSON.parse(fixture("argenprop-cards.json")) as RawCard[], "Palermo");
    expect(list).toHaveLength(3);
    expect(list[0]).toMatchObject({
      id: "argenprop:20681950",
      rent: { amount: 450_000, currency: "ARS" },
      expenses: { amount: 160_000, currency: "ARS" },
      rooms: 1,
      m2: 35,
      address: "Avenida Santa Fe 3300",
      area: "Palermo",
    });
    expect(list[0].url).toMatch(/^https:\/\/www\.argenprop\.com\//);
    expect(list[2].photos).toHaveLength(1);
  });

  it("lee las coordenadas de la ficha (con coma decimal)", () => {
    expect(parseCoords(fixture("argenprop-ficha.html"))).toEqual({ lat: -34.58401, lng: -58.42083 });
    expect(parseCoords("<div></div>")).toBeNull();
  });

  it("arma la URL del listado (un solo valor de ambientes)", () => {
    expect(roomsPath({ min: 1, max: 1 })).toBe("monoambiente/");
    expect(roomsPath({ min: 2, max: 3 })).toBe("");
    expect(listUrl("palermo", { min: 2, max: 2 }, 2)).toBe("/departamentos/alquiler/palermo/2-ambientes/orden-menorprecio?pagina-2");
    expect(listUrl("palermo", { min: 2, max: 2 }, 1, true)).toBe("/departamentos/alquiler/palermo/2-ambientes/con-cochera/orden-menorprecio");
  });
});

describe("dolarapi", () => {
  it("toma el precio de venta", () => {
    expect(parseDolarApi('{"compra":1600,"venta":1654.4,"casa":"bolsa"}')).toBe(1654.4);
    expect(parseDolarApi("{}")).toBeNull();
  });
});

describe("errores de un sitio", () => {
  it("los dice sin repetir el sitio ni el \"Error:\" de la pagina", () => {
    expect(explain("zonaprop", new Error("Error: Zonaprop respondió 500"))).toBe("Zonaprop respondió 500");
    expect(explain("argenprop", new Error("no devolvió avisos"))).toBe("Argenprop: no devolvió avisos");
    expect(explain("mercadolibre", new Error("The operation was aborted due to timeout"))).toBe("MercadoLibre tardó demasiado en responder");
  });
});
