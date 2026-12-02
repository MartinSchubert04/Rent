// Los barrios de CABA (y las zonas que los sitios separan, como Palermo Soho o Belgrano R) con el
// nombre que usa cada sitio en sus URLs. El id es el de MercadoLibre. Argenprop usa casi los mismos
// (verificados uno por uno el 2026-12-02); Zonaprop se resuelve por nombre con su autocompletado
// (sites/zonaprop.ts). null: ese sitio no tiene ese barrio.

export interface Place {
  id: string;
  name: string;
  /** El barrio grande al que pertenece una zona (Palermo Soho → Palermo). */
  parent: string | null;
  argenprop: string | null;
}

const P = (id: string, name: string, parent: string | null = null, argenprop: string | null = id): Place => ({ id, name, parent, argenprop });

export const PLACES: Place[] = [
  P("agronomia", "Agronomía"),
  P("almagro", "Almagro"),
  P("balvanera", "Balvanera"),
  P("barracas", "Barracas"),
  P("barrio-norte", "Barrio Norte", "Recoleta"),
  P("belgrano", "Belgrano"),
  P("belgrano-barrancas", "Barrancas de Belgrano", "Belgrano"),
  P("belgrano-c", "Belgrano C", "Belgrano"),
  P("belgrano-chico", "Belgrano Chico", "Belgrano"),
  P("belgrano-r", "Belgrano R", "Belgrano"),
  P("boedo", "Boedo"),
  P("botanico", "Botánico", "Palermo"),
  P("caballito", "Caballito"),
  P("chacarita", "Chacarita"),
  P("coghlan", "Coghlan"),
  P("colegiales", "Colegiales"),
  P("congreso", "Congreso", "Balvanera"),
  P("constitucion", "Constitución"),
  P("flores", "Flores"),
  P("floresta", "Floresta"),
  P("la-boca", "La Boca", null, "boca"),
  P("las-canitas", "Las Cañitas", "Palermo"),
  P("liniers", "Liniers"),
  P("mataderos", "Mataderos"),
  P("monserrat", "Monserrat"),
  P("monte-castro", "Monte Castro"),
  P("nueva-pompeya", "Nueva Pompeya", null, "pompeya"),
  P("nunez", "Núñez"),
  P("once", "Once", "Balvanera"),
  P("palermo", "Palermo"),
  P("palermo-chico", "Palermo Chico", "Palermo"),
  P("palermo-hollywood", "Palermo Hollywood", "Palermo"),
  P("palermo-nuevo", "Palermo Nuevo", "Palermo"),
  P("palermo-soho", "Palermo Soho", "Palermo"),
  P("palermo-viejo", "Palermo Viejo", "Palermo"),
  P("parque-avellaneda", "Parque Avellaneda"),
  P("parque-centenario", "Parque Centenario", "Caballito"),
  P("parque-chacabuco", "Parque Chacabuco"),
  P("parque-chas", "Parque Chas"),
  P("parque-patricios", "Parque Patricios"),
  P("paternal", "La Paternal"),
  P("puerto-madero", "Puerto Madero"),
  P("recoleta", "Recoleta"),
  P("retiro", "Retiro"),
  P("saavedra", "Saavedra"),
  P("san-cristobal", "San Cristóbal"),
  P("san-nicolas", "San Nicolás"),
  P("san-telmo", "San Telmo"),
  P("santa-rita", "Santa Rita", null, null),
  P("velez-sarsfield", "Vélez Sarsfield"),
  P("versalles", "Versalles"),
  P("villa-crespo", "Villa Crespo"),
  P("villa-del-parque", "Villa del Parque"),
  P("villa-devoto", "Villa Devoto"),
  P("villa-gral-mitre", "Villa General Mitre", null, "villa-general-mitre"),
  P("villa-lugano", "Villa Lugano"),
  P("villa-luro", "Villa Luro"),
  P("villa-ortuzar", "Villa Ortúzar"),
  P("villa-pueyrredon", "Villa Pueyrredón"),
  P("villa-real", "Villa Real"),
  P("villa-riachuelo", "Villa Riachuelo"),
  P("villa-soldati", "Villa Soldati"),
  P("villa-urquiza", "Villa Urquiza"),
];

const BY_ID = new Map(PLACES.map((p) => [p.id, p]));

export const place = (id: string) => BY_ID.get(id);

/** Sin tildes ni mayusculas, para buscar "nunez" o "Núñez" por igual. */
export const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Los barrios cuyo nombre (o el de su barrio grande) contiene el texto. */
export function findPlaces(text: string): Place[] {
  const t = fold(text.trim());
  if (!t) return PLACES;
  return PLACES.filter((p) => fold(p.name).includes(t) || (p.parent && fold(p.parent).includes(t)));
}
