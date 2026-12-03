// La logica compartida por el servidor y la interfaz: plata, filtros, juntar duplicados, la busqueda
// en la URL, como se cuenta un aviso y la geometria del mapa.
import { describe, expect, it } from "vitest";
import { ago, breakdown, specs, tiers } from "./describe.ts";
import { applyFilters, dedupe, isTemporary, plausible, roomRange, streetKey } from "./filters.ts";
import { core, declutter } from "./geo.ts";
import { money, parsePrice, pesos, priced, short } from "./money.ts";
import { areasIn, findPlaces, place } from "./places.ts";
import { defaultQuery, fromParams, normalize, problem, searchParams, toHash } from "./query.ts";
import type { Listing, Priced, Query } from "./types.ts";

const NB = " ";

const listing = (o: Partial<Listing> = {}): Listing => ({
  id: "zonaprop:1",
  site: "zonaprop",
  url: "https://example.com/1",
  title: "Depto",
  address: "Calle 123",
  area: "Palermo",
  lat: -34.58,
  lng: -58.42,
  rent: { amount: 800_000, currency: "ARS" },
  expenses: { amount: 200_000, currency: "ARS" },
  extras: [],
  rooms: 2,
  bedrooms: 1,
  bathrooms: 1,
  m2: 40,
  photos: [],
  temporary: false,
  ...o,
});

const q = (o: Partial<Query> = {}): Query => ({ ...defaultQuery(), areas: ["palermo"], ...o });

describe("money", () => {
  it("el total es alquiler + expensas + otros cargos, en pesos", () => {
    const p = priced(listing({ rent: { amount: 500, currency: "USD" }, extras: [{ label: "ABL", money: { amount: 10_000, currency: "ARS" } }] }), 1_600);
    expect(p.rentArs).toBe(800_000);
    expect(p.total).toBe(1_010_000);
  });

  it("sin expensas informadas el total es el alquiler", () => {
    expect(priced(listing({ expenses: null }), 1_600).total).toBe(800_000);
  });

  it("escribe los montos cortos para los pines", () => {
    expect(short(1_200_000)).toBe("1.2M");
    expect(short(1_000_000)).toBe("1M");
    expect(short(12_400_000)).toBe("12M");
    expect(short(800_000)).toBe("800k");
    expect(short(849_600)).toBe("850k");
  });

  it("escribe los montos largos sin cortar la linea entre el signo y el numero", () => {
    expect(pesos(1_077_000)).toBe(`$${NB}1.077.000`);
    expect(money({ amount: 850, currency: "USD" })).toBe(`USD${NB}850`);
  });

  it("lee los precios de los sitios", () => {
    expect(parsePrice("$ 450.000")).toEqual({ amount: 450_000, currency: "ARS" });
    expect(parsePrice("USD 1.200")).toEqual({ amount: 1_200, currency: "USD" });
    expect(parsePrice("u$s 900")).toEqual({ amount: 900, currency: "USD" });
    expect(parsePrice("$ 950")).toEqual({ amount: 950, currency: "USD" });
    expect(parsePrice("Consultar precio")).toBeNull();
  });
});

describe("filters", () => {
  const usd = 1_600;
  const a = priced(listing({ id: "zonaprop:a" }), usd);
  const b = priced(listing({ id: "mercadolibre:b", site: "mercadolibre", lat: -34.58005, photos: [], expenses: null }), usd);
  const c = priced(listing({ id: "argenprop:c", site: "argenprop", lat: -34.6, rent: { amount: 600_000, currency: "ARS" }, rooms: 1, m2: 25 }), usd);

  it("junta el mismo departamento de varios sitios y se queda con el que tiene expensas", () => {
    const out = dedupe([b, a, c]);
    expect(out).toHaveLength(2);
    const twin = out.find((p) => p.id === "zonaprop:a");
    expect(twin?.also).toEqual([{ site: "mercadolibre", url: b.url }]);
  });

  it("junta las publicaciones repetidas del mismo sitio y la misma direccion escrita distinto", () => {
    const at = (id: string, site: Priced["site"], over: Partial<Listing>) => priced(listing({ id, site, expenses: null, ...over }), usd);
    // Perdriel 4489: cuatro avisos de MercadoLibre iguales
    const ml = [1, 2, 3, 4].map((n) => at(`mercadolibre:${n}`, "mercadolibre", { address: "Perdriel 4489, Villa Lynch", rooms: 3, m2: 65 }));
    const one = dedupe(ml);
    expect(one).toHaveLength(1);
    expect(one[0]).toMatchObject({ posts: 4, also: [] });
    // Zárate 1418: lejos en el mapa, ambientes distintos, mismos m²
    const x = at("mercadolibre:z", "mercadolibre", { address: "Zarate 1418, Villa Lynch, General San Martín", rooms: 1, m2: 50, lat: -34.58, lng: -58.42 });
    const y = at("zonaprop:z", "zonaprop", { address: "Zárate 1418", rooms: 2, m2: 50, lat: -34.581, lng: -58.421 });
    expect(dedupe([x, y])).toHaveLength(1);
    // otro alquiler, otras expensas u otros m²: son otros
    expect(dedupe([x, { ...y, rent: { amount: 1, currency: "ARS" } }])).toHaveLength(2);
    expect(dedupe([x, { ...y, m2: 70 }])).toHaveLength(2);
    expect(dedupe([at("a:1", "zonaprop", { expenses: { amount: 1, currency: "ARS" } }), at("a:2", "argenprop", { expenses: { amount: 2, currency: "ARS" } })])).toHaveLength(2);
    // la misma calle y numero en otra punta del mapa no es el mismo
    expect(dedupe([x, { ...y, lat: -34.7, lng: -58.6 }])).toHaveLength(2);
  });

  it("lee calle y numero de una direccion", () => {
    expect(streetKey("Zárate 1418, Villa Lynch")).toBe("zarate 1418");
    expect(streetKey("Juan Francisco Segui Al 3500, Palermo")).toBe(streetKey("Juan Francisco Segui al 3500"));
    expect(streetKey("Av. Santa Fe 3200")).toBe("santa fe 3200");
    expect(streetKey("Sáenz Peña Al 2536 Planta Baja A, Villa Maipú")).toBe("saenz pena 2536");
    expect(streetKey("Echeverria 2717 Villa Maipu, Villa Maipú")).toBe("echeverria 2717");
    expect(streetKey("Palermo Soho")).toBeNull();
  });

  it("filtra sin volver a buscar y ordena por total", () => {
    const list = [a, c];
    expect(applyFilters(list, q()).map((p) => p.id)).toEqual(["argenprop:c", "zonaprop:a"]);
    expect(applyFilters(list, q({ rooms: [2] })).map((p) => p.id)).toEqual(["zonaprop:a"]);
    expect(applyFilters(list, q({ maxTotal: 900_000 })).map((p) => p.id)).toEqual(["argenprop:c"]);
    expect(applyFilters(list, q({ minM2: 30 })).map((p) => p.id)).toEqual(["zonaprop:a"]);
    expect(applyFilters(list, q({ minTotal: 900_000 })).map((p) => p.id)).toEqual(["zonaprop:a"]);
    expect(applyFilters(list, q({ maxM2: 30 })).map((p) => p.id)).toEqual(["argenprop:c"]);
    // sin m² no se sabe si se pasa: queda
    expect(applyFilters([{ ...a, m2: null }], q({ maxM2: 30 }))).toHaveLength(1);
    expect(applyFilters([a, b], q({ unknownExpenses: false })).map((p) => p.id)).toEqual(["zonaprop:a"]);
  });

  it("4 ambientes cuenta como 4 o mas", () => {
    const big = priced(listing({ id: "x:5", rooms: 5 }), usd);
    expect(applyFilters([big], q({ rooms: [4] }))).toHaveLength(1);
    expect(roomRange([2, 4])).toEqual({ min: 2, max: null });
    expect(roomRange([1, 3])).toEqual({ min: 1, max: 3 });
    expect(roomRange([])).toBeNull();
  });

  it("descarta precios que no son un alquiler mensual y detecta temporarios", () => {
    expect(plausible(listing({ rent: { amount: 75_000, currency: "ARS" } }))).toBe(false);
    expect(plausible(listing({ rent: { amount: 60, currency: "USD" } }))).toBe(false);
    expect(plausible(listing())).toBe(true);
    expect(isTemporary("Alquiler temporario por día")).toBe(true);
    expect(isTemporary("Depto 2 ambientes con balcón")).toBe(false);
  });
});

describe("query", () => {
  it("completa datos viejos o rotos", () => {
    const n = normalize({ areas: ["palermo", "no-existe", "palermo"], rooms: [9, 2, 2], maxTotal: -5 as number } as Partial<Query>);
    expect(n.areas).toEqual(["palermo"]);
    expect(n.rooms).toEqual([2]);
    expect(n.maxTotal).toBeNull();
    expect(n.sites).toEqual(["mercadolibre", "zonaprop", "argenprop"]);
  });

  it("dice que falta para buscar", () => {
    expect(problem(defaultQuery())).toBe("Elegí al menos un barrio o dibujá una zona");
    expect(problem({ ...defaultQuery(), zone: [[0, 0], [0, 1], [1, 1]] })).toBe("La zona no toca ningún barrio ni localidad");
    expect(problem(q({ sites: [] }))).toBe("Prendé al menos un sitio");
    expect(problem(q())).toBeNull();
  });

  it("va y vuelve de la URL", () => {
    const x = q({ areas: ["palermo", "villa-crespo"], rooms: [2, 3], minTotal: 400_000, maxTotal: 900_000, minM2: 35, maxM2: 80, temporary: true, unknownExpenses: false });
    expect(fromParams(new URLSearchParams(toHash(x)))).toEqual(x);
    expect(searchParams(x).toString()).toBe("areas=palermo%2Cvilla-crespo&rooms=2%2C3&sites=mercadolibre%2Czonaprop%2Cargenprop");
    const g = q({ areas: ["palermo"], garage: true });
    expect(fromParams(new URLSearchParams(toHash(g)))).toEqual(g);
    expect(searchParams(g).get("garage")).toBe("1");
    expect(normalize({ areas: ["palermo"] }).garage).toBe(false);
    const z = q({ areas: ["palermo"], zone: [[-34.58, -58.43], [-34.59, -58.42], [-34.6, -58.44]] });
    expect(searchParams(z).get("zone")).toBe("-34.58000,-58.43000;-34.59000,-58.42000;-34.60000,-58.44000");
    expect(fromParams(new URLSearchParams(toHash(z)))).toEqual(z);
    // con zona entran hasta 12 lugares; elegidos a mano, 8
    const many = ["palermo", "villa-crespo", "almagro", "caballito", "boedo", "flores", "floresta", "chacarita", "colegiales", "belgrano", "nunez", "saavedra", "coghlan", "agronomia"];
    expect(normalize({ areas: many }).areas).toHaveLength(8);
    expect(normalize({ areas: many, zone: z.zone }).areas).toHaveLength(12);
  });
});

describe("places", () => {
  it("encuentra barrios sin tildes y por su barrio grande", () => {
    expect(findPlaces("nunez").map((p) => p.id)).toContain("nunez");
    expect(findPlaces("palermo").length).toBeGreaterThan(1);
  });

  it("encuentra partidos y localidades del GBA, lo que empieza igual primero", () => {
    expect(findPlaces("martinez")[0]).toMatchObject({ id: "san-isidro/martinez", argenprop: "martinez", ml: "bsas-gba-norte/san-isidro/martinez" });
    expect(findPlaces("devoto")[0].id).toBe("villa-devoto");
    expect(findPlaces("san martin").map((p) => p.id)).toContain("general-san-martin");
    expect(place("general-san-martin")?.argenprop).toBe("partido-de-general-san-martin");
  });

  it("dice que lugares toca una zona dibujada", () => {
    // un cuadrado chico en el medio de Palermo, y otro alrededor de Martinez
    const palermo: [number, number][] = [[-34.583, -58.428], [-34.583, -58.418], [-34.578, -58.418], [-34.578, -58.428]];
    expect(areasIn(palermo)).toEqual(["palermo"]);
    const martinez: [number, number][] = [[-34.5, -58.522], [-34.5, -58.51], [-34.49, -58.51], [-34.49, -58.522]];
    expect(areasIn(martinez)).toContain("san-isidro/martinez");
    // casi todo en Palermo y una punta en Villa Crespo: Palermo primero
    const most: [number, number][] = [[-34.583, -58.44], [-34.583, -58.415], [-34.597, -58.415], [-34.597, -58.44]];
    const order = areasIn(most);
    expect(order.indexOf("palermo")).toBeLessThan(order.indexOf("villa-crespo"));
  });
});

describe("describe", () => {
  const p: Priced = { ...priced(listing({ rent: { amount: 500, currency: "USD" } }), 1_600), also: [] };

  it("desglosa el total y muestra en pesos lo que vino en dolares", () => {
    expect(breakdown(p, 1_600)).toEqual([
      { label: "Alquiler", value: `USD${NB}500`, ars: `$${NB}800.000` },
      { label: "Expensas", value: `$${NB}200.000`, ars: null },
    ]);
  });

  it("cuenta los datos en una linea", () => {
    expect(specs(p)).toBe("2 amb · 1 dorm · 1 baño · 40 m²");
    expect(specs({ ...p, rooms: 1, bedrooms: 0, bathrooms: null, m2: null })).toBe("Monoambiente");
  });

  it("reparte los totales en tercios", () => {
    const list = [1, 2, 3, 4, 5, 6].map((t) => ({ ...p, total: t * 100 }));
    const tier = tiers(list);
    expect([100, 300, 600].map(tier)).toEqual(["cheap", "mid", "pricey"]);
  });

  it("dice hace cuanto", () => {
    expect(ago(0, 30_000)).toBe("recién");
    expect(ago(0, 5 * 60_000)).toBe("hace 5 min");
    expect(ago(0, 2 * 3_600_000)).toBe("hace 2 h");
  });
});

describe("geo", () => {
  it("deja con precio a los que no se pisan, primero los mas baratos y el elegido", () => {
    const boxes = [
      { id: "a", x: 0, y: 0, w: 40, h: 20 },
      { id: "b", x: 10, y: 5, w: 40, h: 20 },
      { id: "c", x: 100, y: 0, w: 40, h: 20 },
    ];
    expect([...declutter(boxes)]).toEqual(["a", "c"]);
    expect([...declutter(boxes, "b")]).toEqual(["b", "c"]);
  });

  it("encuadra sin el aviso mal ubicado", () => {
    const pts: [number, number][] = Array.from({ length: 20 }, (_, i) => [-34.58 - i * 0.001, -58.42 - i * 0.001]);
    pts.push([-34.4, -58.5]);
    const box = core(pts)!;
    expect(box[1][0]).toBeLessThan(-34.5);
    expect(core([])).toBeNull();
  });
});
