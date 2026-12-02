// Modelo de datos compartido entre el servidor y la interfaz: que se busca (Query), que devuelve
// cada sitio (Listing) y la respuesta de /api/search. El total de un aviso es siempre alquiler +
// expensas (+ otros cargos si el sitio los da), en pesos; el desglose queda en el aviso.

export type SiteId = "mercadolibre" | "zonaprop" | "argenprop";

/** Plata en la moneda en que la publica el sitio. */
export interface Money {
  amount: number;
  currency: "ARS" | "USD";
}

/** Un cargo mensual del aviso: el alquiler, las expensas u otro. */
export interface Charge {
  label: string;
  money: Money;
}

export interface Listing {
  /** `<sitio>:<id del sitio>` */
  id: string;
  site: SiteId;
  url: string;
  title: string;
  address: string;
  /** El barrio tal como lo dice el sitio. */
  area: string;
  lat: number | null;
  lng: number | null;
  rent: Money;
  /** null: el aviso no las informa (no es lo mismo que 0). */
  expenses: Money | null;
  /** Otros cargos mensuales que el sitio separa (pocos lo hacen). */
  extras: Charge[];
  rooms: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  /** m² cubiertos (o totales si es lo unico que hay). */
  m2: number | null;
  photos: string[];
  /** Temporario: por dia, semana o con contrato corto. */
  temporary: boolean;
}

/** Un aviso con su total en pesos, listo para mostrar. */
export interface Priced extends Listing {
  total: number;
  rentArs: number;
  expensesArs: number | null;
  extrasArs: number;
  /** Otros sitios donde esta el mismo departamento (mismo lugar, mismo alquiler). */
  also: { site: SiteId; url: string }[];
}

export interface Query {
  /** Ids de barrios de places.ts */
  areas: string[];
  /** Ambientes aceptados (4 = 4 o mas); vacio = cualquiera. */
  rooms: number[];
  /** Total maximo en pesos (alquiler + expensas); null = sin tope. */
  maxTotal: number | null;
  minM2: number | null;
  temporary: boolean;
  /** Incluir avisos sin expensas informadas. */
  unknownExpenses: boolean;
  sites: SiteId[];
}

export interface SiteReport {
  site: SiteId;
  count: number;
  error: string | null;
  ms: number;
}

export interface SearchResult {
  query: Query;
  listings: Priced[];
  sites: SiteReport[];
  /** Pesos por dolar usados para pasar los avisos en USD. */
  usd: { rate: number; source: string };
  at: number;
}
