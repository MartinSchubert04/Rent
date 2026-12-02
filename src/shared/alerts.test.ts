// Las alertas sin red: cuando corren, como se cuenta el horario, que avisos se mandan y el mensaje.
import { describe, expect, it } from "vitest";
import { alertText, defaultName, describeSchedule, nextRun, normalizeSchedule, normalizeWatch, pick } from "./alerts.ts";
import { priced } from "./money.ts";
import type { Listing, Priced } from "./types.ts";

const at = (y: number, mo: number, d: number, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();

const listing = (id: string, rent: number): Priced => {
  const l: Listing = {
    id: `zonaprop:${id}`,
    site: "zonaprop",
    url: `https://www.zonaprop.com.ar/${id}`,
    title: "Depto",
    address: "Guise 1900",
    area: "Palermo",
    lat: -34.59,
    lng: -58.42,
    rent: { amount: rent, currency: "ARS" },
    expenses: { amount: 100_000, currency: "ARS" },
    extras: [],
    rooms: 2,
    bedrooms: 1,
    bathrooms: 1,
    m2: 40,
    photos: [],
    temporary: false,
  };
  return priced(l, 1_600);
};

describe("nextRun", () => {
  it("cada N horas cuenta desde la ultima vez", () => {
    expect(nextRun({ kind: "every", hours: 6 }, at(2026, 12, 2, 10))).toBe(at(2026, 12, 2, 16));
  });

  it("a ciertas horas: la proxima de hoy, o la primera del proximo dia que toca", () => {
    const s = { kind: "at" as const, times: ["18:00", "09:00"], days: [1, 3, 5] };
    // 2026-12-02 es miercoles
    expect(nextRun(s, at(2026, 12, 2, 10))).toBe(at(2026, 12, 2, 18));
    expect(nextRun(s, at(2026, 12, 2, 18))).toBe(at(2026, 12, 4, 9));
    expect(nextRun({ kind: "at", times: [], days: [1] }, at(2026, 12, 2))).toBeNull();
  });
});

describe("horario", () => {
  it("se cuenta en palabras", () => {
    expect(describeSchedule({ kind: "every", hours: 1 })).toBe("Cada hora");
    expect(describeSchedule({ kind: "every", hours: 6 })).toBe("Cada 6 horas");
    expect(describeSchedule({ kind: "at", times: ["18:00", "09:00"], days: [0, 1, 2, 3, 4, 5, 6] })).toBe("Todos los días a las 09:00 y 18:00");
    expect(describeSchedule({ kind: "at", times: ["09:00"], days: [5, 1] })).toBe("Lun, Vie a las 09:00");
  });

  it("completa o corrige lo que llega", () => {
    expect(normalizeSchedule({ kind: "every", hours: 5 })).toEqual({ kind: "every", hours: 6 });
    expect(normalizeSchedule({ kind: "at", times: ["25:00", "08:30", "08:30"], days: [9] })).toEqual({ kind: "at", times: ["08:30"], days: [0, 1, 2, 3, 4, 5, 6] });
    expect(normalizeSchedule(null)).toEqual({ kind: "every", hours: 6 });
  });
});

describe("alerta", () => {
  it("tiene nombre por defecto con los lugares", () => {
    expect(defaultName(["palermo", "villa-crespo"])).toBe("Palermo, Villa Crespo");
    expect(defaultName(["palermo", "villa-crespo", "san-isidro/martinez"])).toBe("Palermo y 2 más");
    expect(normalizeWatch({ id: "x", query: { areas: ["palermo"] } as never })).toMatchObject({ name: "Palermo", onlyNew: true, count: 5, enabled: true });
  });

  it("manda los nuevos (contando el mismo depto en otro sitio como visto) o los mas baratos", () => {
    const a = listing("a", 500_000);
    const b = { ...listing("b", 600_000), also: [{ site: "argenprop" as const, url: "https://www.argenprop.com/b" }] };
    const c = listing("c", 700_000);
    const seen = new Set(["https://www.zonaprop.com.ar/a", "https://www.argenprop.com/b"]);
    expect(pick([a, b, c], seen, true, 5).map((p) => p.id)).toEqual(["zonaprop:c"]);
    expect(pick([a, b, c], seen, false, 2).map((p) => p.id)).toEqual(["zonaprop:a", "zonaprop:b"]);
  });

  it("arma el mensaje con el total, el desglose, los datos y los links", () => {
    const w = normalizeWatch({ id: "x", name: "Palermo", query: { areas: ["palermo"] } as never });
    const text = alertText(w, [listing("a", 500_000)], 12, 1_600, "http://mrtn-server:7720");
    expect(text).toContain("*Rent · Palermo*");
    expect(text).toContain("1 aviso nuevo (de 12)");
    expect(text).toContain("*$ 600.000*/mes");
    expect(text).toContain("Alquiler $ 500.000 + Expensas $ 100.000");
    expect(text).toContain("2 amb · 1 dorm · 1 baño · 40 m² · Guise 1900, Palermo");
    expect(text).toContain("https://www.zonaprop.com.ar/a");
    expect(text).toContain("Ver todo: http://mrtn-server:7720/#areas=palermo");
  });
});
