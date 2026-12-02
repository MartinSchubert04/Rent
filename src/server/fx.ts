// El dolar para pasar a pesos los alquileres publicados en USD: el MEP (dolar bolsa, venta) de
// dolarapi.com, que es al que se cambia de verdad para pagar un alquiler en dolares. Se guarda 6 h;
// si la API no responde se usa el ultimo que se tenga, y si nunca hubo, el oficial del BCRA.
import { get, HOUR, set } from "./cache.ts";
import { getText } from "./net.ts";

export interface Usd {
  rate: number;
  source: string;
}

export function parseDolarApi(body: string): number | null {
  const j = JSON.parse(body) as { venta?: number };
  return typeof j.venta === "number" && j.venta > 0 ? j.venta : null;
}

export async function usd(): Promise<Usd> {
  const fresh = get<Usd>("fx:usd", 6 * HOUR);
  if (fresh) return fresh;
  for (const [url, source] of [
    ["https://dolarapi.com/v1/dolares/bolsa", "dólar MEP"],
    ["https://dolarapi.com/v1/dolares/oficial", "dólar oficial"],
  ] as const) {
    try {
      const rate = parseDolarApi(await getText(url, 8000));
      if (rate) {
        const v = { rate, source };
        set("fx:usd", v);
        return v;
      }
    } catch {
      // probar la siguiente
    }
  }
  const old = get<Usd>("fx:usd", Infinity);
  if (old) return old;
  throw new Error("No se pudo saber el valor del dólar");
}
