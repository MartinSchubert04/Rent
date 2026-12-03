// Los contornos de los lugares elegidos, para resaltarlos en el mapa: se le piden al servidor
// (/api/outlines) y quedan guardados mientras la pagina esta abierta.
import type { LatLng } from "../../shared/geo.ts";

const known = new Map<string, LatLng[][] | null>();

/** Los anillos de todos esos lugares juntos (los que no tienen contorno no suman nada). */
export async function outlines(ids: string[]): Promise<LatLng[][]> {
  const missing = ids.filter((id) => !known.has(id));
  if (missing.length) {
    try {
      const r = await fetch(`/api/outlines?areas=${encodeURIComponent(missing.join(","))}`);
      if (r.ok) for (const [id, rings] of Object.entries((await r.json()) as Record<string, LatLng[][] | null>)) known.set(id, rings);
    } catch {
      // sin servidor: el mapa queda sin resaltar, nada mas
    }
  }
  return ids.flatMap((id) => known.get(id) ?? []);
}
