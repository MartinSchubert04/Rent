// Pedidos HTTP del servidor a los sitios que responden sin navegador (MercadoLibre, el dolar): con
// el User-Agent de un Chrome comun, en español, con limite de tiempo y de a uno por sitio
// (serial()), con una pausa corta entre pedidos para no cargar al sitio.

export const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";

export async function getText(url: string, timeoutMs = 20_000): Promise<string> {
  const r = await fetch(url, {
    headers: { "user-agent": UA, "accept-language": "es-AR,es;q=0.9", accept: "text/html,application/json;q=0.9,*/*;q=0.8" },
    signal: AbortSignal.timeout(timeoutMs),
    redirect: "follow",
  });
  if (!r.ok) throw new Error(`${new URL(url).hostname} respondió ${r.status}`);
  return r.text();
}

/** El sitio no tiene ese lugar (el mensaje es su nombre): no es un error, se cuenta aparte. */
export class Unknown extends Error {}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Una cola por sitio: las tareas corren de a una, con `gap` ms entre una y otra. */
export function serial(gap: number) {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(task: () => Promise<T>): Promise<T> => {
    const run = tail.then(task, task);
    tail = run.then(
      () => sleep(gap),
      () => sleep(gap),
    );
    return run;
  };
}

/** Corre `fn` sobre cada elemento con a lo sumo `n` a la vez; el orden del resultado es el de entrada. */
export async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  const worker = async () => {
    while (i < items.length) {
      const k = i++;
      out[k] = await fn(items[k]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
  return out;
}
