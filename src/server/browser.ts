// El Chrome headless del servidor, para los sitios que solo responden a un navegador (Zonaprop tiene
// Cloudflare, Argenprop un desafio de AWS): como una persona, se abre una pagina del sitio, el
// navegador pasa solo el desafio automatico, y despues se usa la API del sitio desde adentro de esa
// pagina (mismas cookies). No resuelve captchas: si un sitio pide uno, la busqueda lo dice.
//
// Chrome se lanza como un proceso comun (headless, DevTools en un puerto local) y se maneja con lo
// minimo del protocolo de DevTools (navegar y evaluar), igual que scripts/ de Tramo: con puppeteer,
// que activa mas cosas al conectarse, los dos sitios lo frenaban.
// Una pestaña por sitio, de a una tarea por sitio, que se recarga cada 30 minutos; el navegador se
// cierra a los 10 minutos sin uso para devolver la memoria.
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { join, resolve } from "node:path";
import type { SiteId } from "../shared/types.ts";
import { UA, serial, sleep } from "./net.ts";

const IDLE = 10 * 60_000;
/** Cada cuanto se vuelve a cargar la pagina del sitio (renueva la sesion). */
const FRESH = 30 * 60_000;
/** Lo que se espera despues de cargar la pagina del sitio, antes de usar su API. */
const SETTLE = 10_000;

export class Blocked extends Error {}

function chromePath(): string {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  if (process.platform === "win32") return "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
  return "/usr/bin/chromium";
}

/** Una pestaña, manejada por su WebSocket de DevTools. */
export class Tab {
  private ws: WebSocket;
  private seq = 0;
  private pending = new Map<number, { ok: (v: unknown) => void; ko: (e: Error) => void }>();
  readonly ready: Promise<void>;

  constructor(wsUrl: string) {
    this.ws = new WebSocket(wsUrl);
    this.ready = new Promise((ok, ko) => {
      this.ws.onopen = () => ok();
      this.ws.onerror = () => ko(new Error("No se pudo hablar con el navegador"));
    });
    this.ws.onmessage = (m) => {
      const d = JSON.parse(String(m.data)) as { id?: number; result?: unknown; error?: { message: string } };
      const p = d.id != null ? this.pending.get(d.id) : undefined;
      if (!p || d.id == null) return;
      this.pending.delete(d.id);
      if (d.error) p.ko(new Error(d.error.message));
      else p.ok(d.result);
    };
    this.ws.onclose = () => {
      for (const p of this.pending.values()) p.ko(new Error("Se cerró el navegador"));
      this.pending.clear();
    };
  }

  get closed() {
    return this.ws.readyState !== WebSocket.OPEN;
  }

  send(method: string, params: Record<string, unknown> = {}, timeout = 60_000): Promise<unknown> {
    const id = ++this.seq;
    return new Promise((ok, ko) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        ko(new Error(`${method}: timeout`));
      }, timeout);
      this.pending.set(id, {
        ok: (v) => {
          clearTimeout(timer);
          ok(v);
        },
        ko: (e) => {
          clearTimeout(timer);
          ko(e);
        },
      });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async goto(url: string) {
    await this.send("Page.navigate", { url });
  }

  /** Corre `fn` en la pagina con esos argumentos (van como JSON) y devuelve su resultado. */
  async evaluate<A extends unknown[], R>(fn: (...args: A) => R | Promise<R>, ...args: A): Promise<Awaited<R>> {
    const expression = `(${fn.toString()})(...${JSON.stringify(args)})`;
    const r = (await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })) as {
      result?: { value?: unknown };
      exceptionDetails?: { exception?: { description?: string }; text?: string };
    };
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description ?? r.exceptionDetails.text ?? "error en la página").split("\n")[0]);
    return r.result?.value as Awaited<R>;
  }

  title(): Promise<string> {
    return this.evaluate(() => document.title).catch(() => "");
  }

  close() {
    this.ws.close();
  }
}

let started: Promise<string> | null = null;
let chrome: ChildProcess | null = null;
let idle: NodeJS.Timeout | null = null;
const tabs = new Map<SiteId, { tab: Tab; at: number }>();
const queues = new Map<SiteId, ReturnType<typeof serial>>();

/** Un puerto libre de la maquina (el sistema da uno y se suelta enseguida). */
function freePort(): Promise<number> {
  return new Promise((ok, ko) => {
    const srv = createServer();
    srv.once("error", ko);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address() as AddressInfo;
      srv.close(() => ok(port));
    });
  });
}

/**
 * Lanza Chrome y devuelve la direccion de su DevTools. El puerto va fijo: con
 * --remote-debugging-port=0 Chrome se marca como automatizado (navigator.webdriver) y los sitios
 * piden captcha. Antes borra el candado del perfil: si quedo de otro contenedor (otro hostname),
 * Chrome cree que lo usa otra compu y no arranca; el perfil es solo de este proceso.
 */
async function start(): Promise<string> {
  // Ruta absoluta: con una relativa, Chrome en Windows sale enseguida (codigo 21).
  const profile = resolve(process.env.RENT_DATA ?? "data", "chrome");
  mkdirSync(profile, { recursive: true });
  for (const f of ["SingletonLock", "SingletonCookie", "SingletonSocket"]) rmSync(join(profile, f), { force: true });
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const args = [
    "--headless=new",
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    `--user-agent=${UA}`,
    "--window-size=1366,900",
    ...(process.platform === "linux" ? ["--no-sandbox", "--disable-dev-shm-usage"] : []),
    "about:blank",
  ];
  const proc = spawn(chromePath(), args, { stdio: "ignore" });
  chrome = proc;
  proc.once("exit", () => {
    if (chrome !== proc) return;
    chrome = null;
    started = null;
    tabs.clear();
  });
  for (let i = 0; i < 100; i++) {
    if (proc.exitCode != null) break;
    const up = await fetch(`${base}/json/version`).then((r) => r.ok, () => false);
    if (up) return base;
    await sleep(150);
  }
  proc.kill();
  throw new Error("No arrancó el navegador del servidor");
}

function devtools(): Promise<string> {
  started ??= start().catch((e: unknown) => {
    started = null;
    throw e;
  });
  return started;
}

async function newTab(): Promise<Tab> {
  const base = await devtools();
  const t = (await (await fetch(`${base}/json/new?about:blank`, { method: "PUT" })).json()) as { webSocketDebuggerUrl: string };
  const tab = new Tab(t.webSocketDebuggerUrl);
  await tab.ready;
  await tab.send("Page.enable");
  return tab;
}

async function close() {
  for (const { tab } of tabs.values()) tab.close();
  tabs.clear();
  chrome?.kill();
  chrome = null;
  started = null;
}

function touch() {
  if (idle) clearTimeout(idle);
  idle = setTimeout(() => void close(), IDLE);
}

const challenged = (title: string) => /just a moment|un momento|attention required|verif|captcha|humano|robot|could not be satisfied/i.test(title);

async function open(site: SiteId, url: string): Promise<Tab> {
  const old = tabs.get(site);
  if (old && !old.tab.closed && Date.now() - old.at < FRESH) return old.tab;
  const tab = old && !old.tab.closed ? old.tab : await newTab();
  await tab.goto(url);
  // El desafio automatico (Cloudflare, AWS) se resuelve solo en unos segundos, a veces recargando
  // la pagina: se espera a que termine, como una persona que mira la pagina un rato.
  await sleep(SETTLE);
  for (let i = 0; i < 20 && challenged(await tab.title()); i++) await sleep(1000);
  if (challenged(await tab.title())) {
    tabs.delete(site);
    throw new Blocked(`${new URL(url).hostname} pide verificar que no sos un robot`);
  }
  tabs.set(site, { tab, at: Date.now() });
  return tab;
}

/**
 * Corre `fn` con la pestaña del sitio abierta en `url` (la carga si hace falta). Las tareas de un
 * mismo sitio van de a una; si algo falla, la proxima vez se vuelve a cargar la pagina.
 */
export function onSite<T>(site: SiteId, url: string, fn: (tab: Tab) => Promise<T>): Promise<T> {
  let q = queues.get(site);
  if (!q) queues.set(site, (q = serial(300)));
  return q(async () => {
    touch();
    try {
      return await fn(await open(site, url));
    } catch (e) {
      const t = tabs.get(site);
      if (t) t.at = 0;
      throw e;
    } finally {
      touch();
    }
  });
}

export const shutdown = close;
