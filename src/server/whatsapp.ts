// Mandar un mensaje de WhatsApp al numero propio, por el WAHA del servidor (el mismo que usan los
// otros proyectos). Se configura con WAHA_URL (http://waha:3000 en la red de Docker), WAHA_API_KEY
// y WAHA_SESSION; el destinatario es el numero de la propia sesion, asi que no se guarda ningun
// telefono. Sin WAHA_API_KEY las alertas no pueden mandar y la interfaz lo dice.

const BASE = process.env.WAHA_URL ?? "http://waha:3000";
const KEY = process.env.WAHA_API_KEY ?? "";
const SESSION = process.env.WAHA_SESSION ?? "Martin";

export interface WhatsappStatus {
  ready: boolean;
  /** Por que no se puede mandar, en palabras (null si se puede). */
  problem: string | null;
}

function call(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${BASE}${path}`, {
    ...init,
    headers: { "content-type": "application/json", "x-api-key": KEY },
    signal: AbortSignal.timeout(20_000),
  });
}

/** El chat propio de la sesion ("549...@c.us"), o el problema. */
async function me(): Promise<{ id: string } | { problem: string }> {
  if (!KEY) return { problem: "Falta configurar WhatsApp en el servidor (WAHA_API_KEY)" };
  try {
    const r = await call(`/api/sessions/${encodeURIComponent(SESSION)}`);
    if (!r.ok) return { problem: `WhatsApp (WAHA) respondió ${r.status}` };
    const s = (await r.json()) as { status?: string; me?: { id?: string } };
    if (s.status === "SCAN_QR_CODE") return { problem: "La sesión de WhatsApp necesita escanear el QR de nuevo" };
    if (s.status !== "WORKING" || !s.me?.id) return { problem: `La sesión de WhatsApp está en ${s.status ?? "un estado raro"}` };
    return { id: s.me.id };
  } catch {
    return { problem: "No se pudo conectar con WhatsApp (WAHA)" };
  }
}

export async function status(): Promise<WhatsappStatus> {
  const m = await me();
  return "id" in m ? { ready: true, problem: null } : { ready: false, problem: m.problem };
}

/** Manda el texto al numero propio. Tira un error con el motivo si no puede. */
export async function sendToMe(text: string): Promise<void> {
  const m = await me();
  if (!("id" in m)) throw new Error(m.problem);
  const r = await call("/api/sendText", { method: "POST", body: JSON.stringify({ session: SESSION, chatId: m.id, text, linkPreview: false }) });
  if (!r.ok) throw new Error(`WhatsApp no mandó el mensaje (${r.status})`);
}
