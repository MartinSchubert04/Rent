// El servidor de Rent: la interfaz ya compilada (dist/) y la API. Sin dependencias para HTTP
// (node:http). Escucha en RENT_BIND (127.0.0.1:7720 por defecto): afuera solo se llega por la
// tailnet (deploy/deploy.sh). Rutas:
//   GET /api/health                       {"ok":true,"version":"x.y.z"}
//   GET /api/search?areas=&rooms=&sites=  Server-Sent Events: "progress" por sitio y barrio,
//                                         "partial" (SearchResult hasta ahora) cada vez que un
//                                         sitio termina un barrio, al final "result" o "fail"
//   GET /api/outlines?areas=              el contorno de cada lugar ({id: [[lat, lng], ...][] | null})
//   GET /api/watches                      las alertas y si WhatsApp esta listo para mandar
//   POST /api/watches, PUT/DELETE /api/watches/:id, POST /api/watches/:id/run (probar ahora)
import { readFileSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { extname, join, normalize as normPath } from "node:path";
import { shutdown } from "./browser.ts";
import { outline } from "./outlines.ts";
import { search } from "./search.ts";
import { getWatch, list, remove, runWatch, save, startWatches } from "./watches.ts";
import { status } from "./whatsapp.ts";
import type { Watch } from "../shared/types.ts";
import { MAX_AREAS, fromParams, problem } from "../shared/query.ts";

const VERSION = (JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version: string }).version;
const DIST = new URL("../../dist/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const [HOST, PORT] = (process.env.RENT_BIND ?? "127.0.0.1:7720").split(":");

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
  ".json": "application/json",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
};

function json(res: ServerResponse, code: number, body: unknown) {
  res.writeHead(code, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

/** El cuerpo JSON de un pedido (hasta 256 KB). */
async function body(req: IncomingMessage): Promise<Partial<Watch>> {
  let text = "";
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 256_000) throw new Error("Pedido demasiado grande");
  }
  return text ? (JSON.parse(text) as Partial<Watch>) : {};
}

async function serveStatic(path: string, res: ServerResponse) {
  const safe = normPath(decodeURIComponent(path)).replace(/^([/\\])+/, "");
  if (safe.startsWith("..")) return json(res, 400, { error: "ruta inválida" });
  let file = join(DIST, safe);
  const s = await stat(file).catch(() => null);
  if (!s?.isFile()) file = join(DIST, "index.html");
  const body = await readFile(file).catch(() => null);
  if (!body) return json(res, 404, { error: "Falta compilar la interfaz (npm run build)" });
  const immutable = file.includes(`${join("dist", "assets")}`);
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": immutable ? "public, max-age=31536000, immutable" : "no-cache" });
  res.end(body);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://x");
  try {
    if (url.pathname === "/api/health") return json(res, 200, { ok: true, version: VERSION });
    if (url.pathname === "/api/search") {
      const q = fromParams(url.searchParams);
      const err = problem(q);
      if (err) return json(res, 400, { error: err });
      res.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" });
      const send = (event: string, data: unknown) => !res.writableEnded && res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      const ping = setInterval(() => !res.writableEnded && res.write(": ping\n\n"), 15_000);
      try {
        send("result", await search(q, (p) => send("progress", p), (r) => send("partial", r)));
      } catch (e) {
        send("fail", { error: e instanceof Error ? e.message : String(e) });
      } finally {
        clearInterval(ping);
        res.end();
      }
      return;
    }
    if (url.pathname === "/api/outlines") {
      const ids = (url.searchParams.get("areas") ?? "").split(",").filter(Boolean).slice(0, MAX_AREAS);
      const found = await Promise.all(ids.map(async (id) => [id, await outline(id)] as const));
      return json(res, 200, Object.fromEntries(found));
    }
    if (url.pathname === "/api/watches") {
      if (req.method === "GET") return json(res, 200, { watches: list(), whatsapp: await status() });
      if (req.method === "POST") {
        const w = save(await body(req));
        return json(res, "error" in w ? 400 : 200, w);
      }
    }
    const one = url.pathname.match(/^\/api\/watches\/([\w-]+)(\/run)?$/);
    if (one) {
      const [, id, run] = one;
      if (!getWatch(id)) return json(res, 404, { error: "Esa alerta ya no existe" });
      if (run && req.method === "POST") return json(res, 200, await runWatch(id));
      if (!run && req.method === "PUT") {
        const w = save(await body(req), id);
        return json(res, "error" in w ? 400 : 200, w);
      }
      if (!run && req.method === "DELETE") {
        remove(id);
        return json(res, 200, { ok: true });
      }
    }
    if (url.pathname.startsWith("/api/")) return json(res, 404, { error: "No existe" });
    await serveStatic(url.pathname, res);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) json(res, 500, { error: "Error interno" });
    else res.end();
  }
});

server.listen(Number(PORT), HOST, () => console.log(`rent ${VERSION} en http://${HOST}:${PORT}`));
const stopWatches = startWatches();

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    stopWatches();
    server.close();
    void shutdown().finally(() => process.exit(0));
  });
}
