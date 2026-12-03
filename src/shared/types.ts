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

export type StationKind = "subte" | "premetro" | "tren";

/** Que tiene cerca un aviso (lo calcula el servidor con sus coordenadas: nearby.ts). */
export interface Near {
  /** La estacion de subte, premetro o tren mas cercana, a menos de 2 km. */
  station: { name: string; kind: StationKind; m: number } | null;
  /** Metros hasta la avenida mas cercana; null: a mas de 1 km. */
  avenue: number | null;
  capital: boolean;
}

/** Un aviso con su total en pesos, listo para mostrar. */
export interface Priced extends Listing {
  total: number;
  rentArs: number;
  expensesArs: number | null;
  extrasArs: number;
  /** Otros sitios donde esta el mismo departamento (mismo lugar, mismo alquiler). */
  also: { site: SiteId; url: string }[];
  /** Cuantas publicaciones son este mismo departamento (falta en lo guardado antes de v0.3.1: 1). */
  posts?: number;
  /** Lo que tiene cerca; falta sin coordenadas (y en lo guardado antes de v0.4.0). */
  near?: Near;
}

export interface Query {
  /** Ids de barrios de places.ts */
  areas: string[];
  /**
   * La zona dibujada en el mapa ([lat, lng] por vertice), o null. Con zona, los barrios son los que
   * toca y solo quedan los avisos de adentro.
   */
  zone: [number, number][] | null;
  /** Ambientes aceptados (4 = 4 o mas); vacio = cualquiera. */
  rooms: number[];
  /** Total minimo en pesos (para dejar afuera lo que es barato por algo); null = sin piso. */
  minTotal: number | null;
  /** Total maximo en pesos (alquiler + expensas); null = sin tope. */
  maxTotal: number | null;
  minM2: number | null;
  /** m² maximos; los avisos que no dicen sus m² pasan (no se sabe si se pasan). */
  maxM2: number | null;
  temporary: boolean;
  /** Incluir avisos sin expensas informadas. */
  unknownExpenses: boolean;
  /** Solo con cochera (se le pide a cada sitio: no todos dicen en el listado si tiene). */
  garage: boolean;
  sites: SiteId[];
  /** Orden de la lista (y lo que mandan las alertas): el total mas bajo, o los recomendados (score.ts). */
  sort: "price" | "best";
}

export interface SiteReport {
  site: SiteId;
  count: number;
  error: string | null;
  ms: number;
  /** Si ya termino (en un resultado parcial, los que siguen buscando estan en false). */
  done: boolean;
  /** Los lugares pedidos que el sitio no tiene (no es un error: se avisa aparte). */
  missing: string[];
}

export interface SearchResult {
  query: Query;
  listings: Priced[];
  sites: SiteReport[];
  /** Pesos por dolar usados para pasar los avisos en USD. */
  usd: { rate: number; source: string };
  at: number;
  /** false mientras algun sitio sigue buscando (los resultados llegan de a partes). */
  complete: boolean;
}

/** Cuando corre una alerta: cada N horas, o a ciertas horas ("09:00") de ciertos dias (0 = domingo). */
export type Schedule = { kind: "every"; hours: number } | { kind: "at"; times: string[]; days: number[] };

/** Una busqueda guardada que corre sola y manda lo que encuentra por WhatsApp. */
export interface Watch {
  id: string;
  name: string;
  query: Query;
  schedule: Schedule;
  /** Mandar solo los avisos que no se mandaron antes (si no hay, no manda nada). */
  onlyNew: boolean;
  /** Cuantos avisos manda como mucho (los mas baratos). */
  count: number;
  enabled: boolean;
  lastRun: number | null;
  nextRun: number | null;
  /** Que paso la ultima vez, en palabras ("Mandé 3 avisos nuevos", "Sin avisos nuevos", un error). */
  lastResult: string | null;
}
