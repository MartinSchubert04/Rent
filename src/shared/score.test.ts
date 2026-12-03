// Los recomendados: que el puntaje premie lo barato, lo que rinde por m², el tamaño y el lugar, y que
// los motivos digan por que.
import { describe, expect, it } from "vitest";
import { avenueScore, inOrder, percentile, recommend, transitScore } from "./score.ts";
import type { Near, Priced } from "./types.ts";

const near = (n: Partial<Near> = {}): Near => ({ station: null, avenue: null, capital: true, ...n });

let id = 0;
const apt = (o: Partial<Priced> = {}): Priced => ({
  id: `t:${++id}`,
  site: "zonaprop",
  url: `https://x/${id}`,
  title: "",
  address: "Calle 123",
  area: "Palermo",
  lat: -34.58,
  lng: -58.43,
  rent: { amount: 500_000, currency: "ARS" },
  expenses: { amount: 100_000, currency: "ARS" },
  extras: [],
  rooms: 2,
  bedrooms: 1,
  bathrooms: 1,
  m2: 40,
  photos: ["https://x/a.jpg"],
  temporary: false,
  total: 600_000,
  rentArs: 500_000,
  expensesArs: 100_000,
  extrasArs: 0,
  also: [],
  near: near(),
  ...o,
});

describe("recomendados", () => {
  it("cuenta el percentil", () => {
    const p = percentile([10, 20, 30, 40, 50]);
    expect(p(10)).toBe(0);
    expect(p(30)).toBe(0.5);
    expect(p(50)).toBe(1);
    expect(percentile([7])(7)).toBe(0.5);
  });

  it("pesa la estacion por distancia y tipo, y la avenida a unas cuadras mas que encima", () => {
    expect(transitScore(near({ station: { name: "Plaza Italia", kind: "subte", m: 250 } }))).toBe(1);
    expect(transitScore(near({ station: { name: "Belgrano C", kind: "tren", m: 250 } }))).toBe(0.85);
    expect(transitScore(near({ station: { name: "X", kind: "subte", m: 1600 } }))).toBe(0);
    expect(avenueScore(near({ avenue: 20 }))).toBe(0.75);
    expect(avenueScore(near({ avenue: 200 }))).toBe(1);
    expect(avenueScore(near({ avenue: null }))).toBe(0);
  });

  it("con el mismo precio gana el mas grande y mejor ubicado, y dice por que", () => {
    const base = Array.from({ length: 6 }, (_, i) => apt({ total: 600_000 + i * 50_000, m2: 35 + i }));
    const good = apt({ total: 600_000, m2: 60, near: near({ station: { name: "Plaza Italia", kind: "subte", m: 180 }, avenue: 150 }) });
    const [first] = recommend([...base, good]);
    expect(first.p.id).toBe(good.id);
    expect(first.score).toBeGreaterThan(70);
    expect(first.why).toContain("A 2 cuadras del subte (Plaza Italia)");
    expect(first.why.some((w) => w.startsWith("60 m²"))).toBe(true);
  });

  it("sin expensas, sin fotos o temporario resta; sin m² no suma", () => {
    const a = apt({ total: 600_000 });
    const b = apt({ total: 600_000, expenses: null, photos: [] });
    const c = apt({ total: 600_000, m2: null });
    const scores = new Map(recommend([a, b, c]).map((x) => [x.p.id, x.score]));
    expect(scores.get(a.id)!).toBeGreaterThan(scores.get(b.id)!);
    expect(scores.get(a.id)!).toBeGreaterThan(scores.get(c.id)!);
  });

  it("Capital suma si la busqueda mezcla con el GBA", () => {
    const caba = apt({ total: 600_000 });
    const gba = apt({ total: 600_000, area: "Villa Maipú", near: near({ capital: false }) });
    const [first] = recommend([gba, caba]);
    expect(first.p.id).toBe(caba.id);
    expect(first.why).toContain("En Capital");
  });

  it("ordena segun lo elegido", () => {
    const cheap = apt({ total: 400_000, m2: 20, near: near({ capital: false }), photos: [] });
    const nice = apt({ total: 450_000, m2: 70, near: near({ station: { name: "Malabia", kind: "subte", m: 100 }, avenue: 120 }) });
    expect(inOrder([cheap, nice], "price").map((p) => p.id)).toEqual([cheap.id, nice.id]);
    expect(inOrder([cheap, nice], "best").map((p) => p.id)).toEqual([nice.id, cheap.id]);
  });
});
