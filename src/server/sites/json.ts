// Leer un pedazo de JSON metido dentro de un HTML (el estado que la pagina trae embebido): desde una
// posicion, hasta donde cierra ese objeto o arreglo, respetando strings y escapes.

export function jsonAt<T>(text: string, start: number): T {
  const open = text[start];
  if (open !== "[" && open !== "{") throw new Error(`No hay JSON en la posición ${start}`);
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === "[" || c === "{") depth++;
    else if (c === "]" || c === "}") {
      depth--;
      if (depth === 0) return JSON.parse(text.slice(start, i + 1)) as T;
    }
  }
  throw new Error("JSON sin cerrar");
}
