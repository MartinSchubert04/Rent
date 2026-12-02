// El servidor de Rent: la interfaz ya compilada (dist/) y la API. Sin dependencias para HTTP
// (node:http). Escucha en RENT_BIND (127.0.0.1:7720 por defecto): afuera solo se llega por la
// tailnet (deploy/deploy.sh). Rutas:
//   GET /api/health                       {"ok":true,"version":"x.y.z"}
//   GET /api/search?areas=&rooms=&sites=  Server-Sent Events: "progress" por sitio y barrio, al
//                                         final "result" (SearchResult) o "fail" (un mensaje)
import { readFileSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { createServer, type ServerResponse } from "node:http";
import { extname, join, normalize as normPath } from "node:path";
import { shutdown } from "./browser.ts";
import { search } from "./search.ts";
import { fromParams, problem } from "../shared/query.ts";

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
        send("result", await search(q, (p) => send("progress", p)));
      } catch (e) {
        send("fail", { error: e instanceof Error ? e.message : String(e) });
      } finally {
        clearInterval(ping);
        res.end();
      }
      return;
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

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    server.close();
    void shutdown().finally(() => process.exit(0));
  });
}
