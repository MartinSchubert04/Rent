// Las alertas desde la interfaz: las trae del servidor (que es quien las corre y manda los WhatsApp),
// las crea, cambia, borra y prueba. El panel de alertas abierto o cerrado tambien vive aca.
import type { Watch } from "../../shared/types.ts";

export const alerts = $state({
  open: false,
  list: [] as Watch[],
  /** Por que WhatsApp no puede mandar (null si puede, o si todavia no se pregunto). */
  whatsapp: null as string | null,
  loading: false,
  /** La alerta que se esta probando ahora. */
  running: null as string | null,
  error: null as string | null,
});

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(path, { ...init, headers: { "content-type": "application/json" } });
  const data = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(data.error ?? `El servidor respondió ${r.status}`);
  return data;
}

async function guard(fn: () => Promise<void>) {
  alerts.error = null;
  try {
    await fn();
  } catch (e) {
    alerts.error = e instanceof Error ? e.message : String(e);
  }
}

export const loadAlerts = () =>
  guard(async () => {
    alerts.loading = true;
    try {
      const r = await call<{ watches: Watch[]; whatsapp: { problem: string | null } }>("/api/watches");
      alerts.list = r.watches;
      alerts.whatsapp = r.whatsapp.problem;
    } finally {
      alerts.loading = false;
    }
  });

const put = (w: Watch) => {
  const i = alerts.list.findIndex((x) => x.id === w.id);
  alerts.list = i < 0 ? [...alerts.list, w] : alerts.list.map((x) => (x.id === w.id ? w : x));
};

/** Guarda una alerta (nueva si no tiene id). Devuelve si salio bien. */
export async function saveAlert(w: Partial<Watch>): Promise<boolean> {
  let ok = false;
  await guard(async () => {
    put(await call<Watch>(w.id ? `/api/watches/${w.id}` : "/api/watches", { method: w.id ? "PUT" : "POST", body: JSON.stringify(w) }));
    ok = true;
  });
  return ok;
}

export const removeAlert = (id: string) =>
  guard(async () => {
    await call(`/api/watches/${id}`, { method: "DELETE" });
    alerts.list = alerts.list.filter((x) => x.id !== id);
  });

/** Corre la alerta ya (busca y manda el WhatsApp si hay algo). */
export const runAlert = (id: string) =>
  guard(async () => {
    alerts.running = id;
    try {
      put(await call<Watch>(`/api/watches/${id}/run`, { method: "POST" }));
    } finally {
      alerts.running = null;
    }
  });
