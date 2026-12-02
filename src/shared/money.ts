// Plata: pasar a pesos, el total de un aviso (alquiler + expensas + otros cargos) y como se escribe
// ("$ 1.077.000" en la lista, "1.1M" / "850k" en los pines del mapa).
import type { Listing, Money, Priced } from "./types.ts";

export const toArs = (m: Money, usd: number) => (m.currency === "USD" ? m.amount * usd : m.amount);

/** Un aviso con su total en pesos. Sin expensas informadas, el total es solo el alquiler (y se marca). */
export function priced(l: Listing, usd: number): Priced {
  const rentArs = toArs(l.rent, usd);
  const expensesArs = l.expenses ? toArs(l.expenses, usd) : null;
  const extrasArs = l.extras.reduce((s, c) => s + toArs(c.money, usd), 0);
  return { ...l, rentArs, expensesArs, extrasArs, total: Math.round(rentArs + (expensesArs ?? 0) + extrasArs), also: [] };
}

const AR = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });

/** "$ 1.077.000" o "USD 850" (con un espacio que no corta la linea entre el signo y el numero). */
export const money = (m: Money) => `${m.currency === "USD" ? "USD" : "$"}\u00a0${AR.format(Math.round(m.amount))}`;

export const pesos = (n: number) => `$\u00a0${AR.format(Math.round(n))}`;

/** Para los pines: 1.077.000 → "1.1M", 850.000 → "850k", 12.500 → "13k". */
export function short(n: number): string {
  if (n >= 1_000_000) {
    const m = n / 1_000_000;
    return `${m >= 10 ? Math.round(m) : (Math.round(m * 10) / 10).toString()}M`;
  }
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`;
  return String(Math.round(n));
}

/**
 * Lee un precio escrito por un sitio ("$ 450.000", "USD 1.200", "u$s 900"). Muchos avisos en
 * dolares se publican con "$": un alquiler de menos de $ 10.000 no existe, asi que se toma como USD.
 */
export function parsePrice(text: string): Money | null {
  const t = text.replace(/\s+/g, " ").trim();
  const n = t.match(/\d[\d.]*(?:,\d+)?/);
  if (!n) return null;
  const amount = Number(n[0].replace(/\./g, "").replace(",", "."));
  if (!amount) return null;
  const usd = /usd|u\$s|us\$|dólar|dolar/i.test(t) || amount < 10_000;
  return { amount, currency: usd ? "USD" : "ARS" };
}
