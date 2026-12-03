// Que tiene cerca un aviso, con datos chicos armados a mano: la estacion mas cercana, la avenida en
// cuadras y si cae en Capital.
import { describe, expect, it } from "vitest";
import { meters, nearby, type Transit } from "./nearby.ts";

const CELL = 0.0008;
const south = -34.7;
const west = -58.6;
const cols = 1000;
/** La celda de la grilla donde cae un punto. */
const cellOf = (lat: number, lng: number) => Math.floor((lat - south) / CELL) * cols + Math.floor((lng - west) / CELL);

const data: Transit = {
  stations: [
    ["Plaza Italia", "subte", -34.5812, -58.421],
    ["Palermo", "tren", -34.5776, -58.4268],
  ],
  avenues: { south, west, cell: CELL, cols, cells: [cellOf(-34.585, -58.42)] },
};

describe("nearby", () => {
  it("mide metros", () => {
    expect(meters([-34.6, -58.4], [-34.6, -58.4])).toBe(0);
    expect(meters([-34.6, -58.4], [-34.609, -58.4])).toBeCloseTo(1002, -1);
  });

  it("encuentra la estacion mas cercana, la avenida y si es Capital", () => {
    const n = nearby(-34.5825, -58.4215, data);
    expect(n.station).toMatchObject({ name: "Plaza Italia", kind: "subte" });
    expect(n.station!.m).toBeLessThan(200);
    expect(n.avenue).not.toBeNull();
    expect(n.avenue!).toBeLessThan(400);
    expect(n.capital).toBe(true);
  });

  it("lejos de todo: sin estacion ni avenida, y afuera de Capital", () => {
    const n = nearby(-34.65, -58.55, data);
    expect(n.station).toBeNull();
    expect(n.avenue).toBeNull();
    expect(n.capital).toBe(false);
  });
});
