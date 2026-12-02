// Como se cuenta un aviso en la lista: el desglose del total ("Alquiler $ 850.000 + Expensas
// $ 227.000"), los datos en una linea ("2 amb · 1 dorm · 45 m²"), en que tercio de precio cae (el
// color del pin) y hace cuanto se busco.
import { money, pesos, toArs } from "./money.ts";
import type { Money, Priced } from "./types.ts";

export interface Part {
  label: string;
  /** Como lo publico el sitio ("USD 500" o "$ 850.000"). */
  value: string;
  /** En pesos, solo si el sitio lo publico en dolares. */
  ars: string | null;
}

/** Lo que suma el total, en orden. Sin expensas informadas, no aparecen (la lista lo avisa aparte). */
export function breakdown(p: Priced, usd: number): Part[] {
  const part = (label: string, m: Money): Part => ({
    label,
    value: money(m),
    ars: m.currency === "USD" ? pesos(toArs(m, usd)) : null,
  });
  const parts = [part("Alquiler", p.rent)];
  if (p.expenses) parts.push(part("Expensas", p.expenses));
  for (const c of p.extras) parts.push(part(c.label, c.money));
  return parts;
}

/** "2 amb · 1 dorm · 1 baño · 45 m²", con lo que haya. */
export function specs(p: Priced): string {
  const out: string[] = [];
  if (p.rooms != null) out.push(p.rooms === 1 ? "Monoambiente" : `${p.rooms} amb`);
  if (p.bedrooms != null && p.bedrooms > 0) out.push(`${p.bedrooms} dorm`);
  if (p.bathrooms != null) out.push(`${p.bathrooms} ${p.bathrooms === 1 ? "baño" : "baños"}`);
  if (p.m2 != null) out.push(`${p.m2} m²`);
  return out.join(" · ");
}

export type Tier = "cheap" | "mid" | "pricey";

/** El tercio de precio de cada total dentro de la lista (verde, amarillo, rojo en el mapa). */
export function tiers(list: Priced[]): (total: number) => Tier {
  const sorted = list.map((p) => p.total).sort((a, b) => a - b);
  // El ultimo total de cada tercio.
  const at = (f: number) => sorted[Math.max(0, Math.ceil(sorted.length * f) - 1)] ?? 0;
  const a = at(1 / 3);
  const b = at(2 / 3);
  return (t) => (t <= a ? "cheap" : t <= b ? "mid" : "pricey");
}

/** "recién", "hace 5 min", "hace 2 h". */
export function ago(at: number, now = Date.now()): string {
  const min = Math.floor((now - at) / 60_000);
  if (min < 1) return "recién";
  if (min < 60) return `hace ${min} min`;
  return `hace ${Math.floor(min / 60)} h`;
}
