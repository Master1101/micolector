// Servidor local para pruebas e2e: sirve la web exportada (apps/app/dist) y manda /api/* a la API local,
// igual que en Vercel (mismo dominio). Uso: node e2e/serve.mjs [puerto] [url-api]
import { createServer, request } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { SECURITY_HEADERS } from "../scripts/security-headers.mjs";

const root = fileURLToPath(new URL("../apps/app/dist/", import.meta.url));
const port = Number(process.argv[2] ?? 8081);
const api = new URL(process.argv[3] ?? "http://127.0.0.1:3001");
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".ico": "image/x-icon", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json", ".ttf": "font/ttf", ".txt": "text/plain", ".mjs": "text/javascript", ".wasm": "application/wasm" };

async function file(path) {
  const p = normalize(join(root, path));
  if (!p.startsWith(root)) return null;
  try { if ((await stat(p)).isFile()) return p; } catch {}
  try { if ((await stat(p + ".html")).isFile()) return p + ".html"; } catch {}
  return null;
}

createServer(async (req, res) => {
  // Mismas cabeceras de seguridad que en Vercel (menos HSTS, que aquí es http).
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) if (k !== "strict-transport-security") res.setHeader(k, v);
  const url = new URL(req.url ?? "/", "http://x");
  // Como en Cloudflare (apps/api/src/worker.ts): cartas, sets, juegos y mapa del sitio los arma la API (SEO).
  // La API usa como plantilla el index.html de la web: levántala con SEO_TEMPLATE=apps/app/dist/index.html.
  const seo = /^\/(card|set)\/(\d+(?:-[a-z0-9-]*)?)\/?$/.exec(url.pathname) ?? /^\/(precios)\/([a-z0-9-]+)\/?$/.exec(url.pathname);
  const sitemap = /^\/sitemap(-[a-z0-9-]+)?\.xml$/.test(url.pathname);
  if (url.pathname === "/api" || url.pathname.startsWith("/api/") || seo || sitemap) {
    const path = seo ? `/seo/${seo[1]}/${seo[2]}` : sitemap ? url.pathname : url.pathname.replace(/^\/api/, "") || "/";
    const fwd = request({ host: api.hostname, port: api.port, method: req.method, path: path + url.search, headers: { ...req.headers, host: api.host } }, (r) => {
      res.writeHead(r.statusCode ?? 502, r.headers);
      r.pipe(res);
    });
    fwd.on("error", () => { res.writeHead(502); res.end("API caída"); });
    req.pipe(fwd);
    return;
  }
  // Como en Vercel: archivo si existe; si no, la app (SPA).
  const p = (await file(decodeURIComponent(url.pathname))) ?? join(root, "index.html");
  res.writeHead(200, { "content-type": types[extname(p)] ?? "application/octet-stream" });
  res.end(await readFile(p));
}).listen(port, () => console.log(`web e2e en http://localhost:${port}`));
