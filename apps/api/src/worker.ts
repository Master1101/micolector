// Entrada para Cloudflare Workers: la web (archivos estáticos) la sirve Cloudflare directo; aquí llegan solo
// /api/*, las páginas con SEO (/card, /set, /precios), el mapa del sitio y el cron diario de avisos.
// La API es la misma de Fastify: cada visita se pasa con app.inject(), sin servidor HTTP.
// Ver wrangler.jsonc y docs/cloudflare.md.
import pg from "pg";
import type { FastifyInstance } from "fastify";
import { requestPool } from "./db.js";

interface Env {
  ASSETS: { fetch(req: Request | string): Promise<Response> };
  HYPERDRIVE?: { connectionString: string };
  [key: string]: unknown;
}
interface Ctx {
  waitUntil(p: Promise<unknown>): void;
}

let ready: Promise<FastifyInstance> | null = null;
/** Cabeceras de seguridad del sitio (CSP, HSTS...): las mismas que _headers pone a la web, para la API y el SEO. */
const SECURITY = ["content-security-policy", "strict-transport-security", "x-content-type-options", "x-frame-options",
  "referrer-policy", "permissions-policy", "cross-origin-opener-policy"];
let securityHeaders: [string, string][] = [];
function appFor(env: Env): Promise<FastifyInstance> {
  if (ready) return ready;
  // Los secretos y variables de Cloudflare llegan en env; el código de la API los lee de process.env.
  for (const [k, v] of Object.entries(env)) if (typeof v === "string") process.env[k] = v;
  process.env.CLOUDFLARE = "1";
  if (env.HYPERDRIVE) process.env.DATABASE_URL = env.HYPERDRIVE.connectionString;
  ready = (async () => {
    const [{ buildApp }, seo] = await Promise.all([import("./app.js"), import("./seo.js")]);
    // Plantilla de las páginas con SEO: el index.html de la web, ya publicado como archivo estático.
    try {
      const res = await env.ASSETS.fetch("https://assets.local/");
      if (res.ok) seo.setPageTemplate(await res.text());
      securityHeaders = SECURITY.flatMap((k) => { const v = res.headers.get(k); return v ? [[k, v] as [string, string]] : []; });
    } catch {
      // sin plantilla se usa una mínima
    }
    const app = await buildApp();
    await app.ready();
    return app;
  })();
  ready.catch(() => (ready = null));
  return ready;
}

/** Igual que en Vercel (scripts/vercel-build.mjs): qué ruta interna de la API atiende cada dirección. */
export function routeOf(pathname: string): string | null {
  let m: RegExpMatchArray | null;
  if ((m = pathname.match(/^\/api(?:\/(.*))?$/))) return "/" + (m[1] ?? "");
  if ((m = pathname.match(/^\/(card|set)\/(\d+(?:-[a-z0-9-]*)?)\/?$/))) return `/seo/${m[1]}/${m[2]}`;
  if ((m = pathname.match(/^\/precios\/([a-z0-9-]+)\/?$/))) return `/seo/precios/${m[1]}`;
  if ((m = pathname.match(/^\/(sitemap(?:-[a-z0-9-]+)?\.xml)$/))) return `/${m[1]}`;
  return null;
}

/** Un pool de conexiones por visita (Cloudflare no deja usar una conexión de otra visita). */
async function withPool<T>(ctx: Ctx, fn: () => Promise<T>): Promise<T> {
  const p = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 4 });
  try {
    return await requestPool.run(p, fn);
  } finally {
    ctx.waitUntil(p.end().catch(() => {}));
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: Ctx): Promise<Response> {
    const url = new URL(request.url);
    const route = routeOf(url.pathname);
    if (route === null) return env.ASSETS.fetch(request);

    const app = await appFor(env);
    const headers: Record<string, string> = {};
    request.headers.forEach((v, k) => (headers[k] = v));
    // Mismos nombres que en Vercel, así security.ts y /geo no cambian.
    const ip = request.headers.get("cf-connecting-ip");
    if (ip) headers["x-real-ip"] = ip;
    const country = request.headers.get("cf-ipcountry");
    if (country) headers["x-vercel-ip-country"] = country;

    const hasBody = request.method !== "GET" && request.method !== "HEAD";
    const payload = hasBody ? Buffer.from(await request.arrayBuffer()) : undefined;
    const res = await withPool(ctx, () =>
      app.inject({
        method: request.method as "GET",
        url: route + url.search,
        headers,
        remoteAddress: ip ?? undefined,
        payload,
      }),
    );

    const out = new Headers();
    for (const [k, v] of Object.entries(res.headers)) {
      if (v === undefined || k === "content-length" || k === "transfer-encoding" || k === "connection") continue;
      if (Array.isArray(v)) v.forEach((x) => out.append(k, String(x)));
      else out.set(k, String(v));
    }
    for (const [k, v] of securityHeaders) if (!out.has(k)) out.set(k, v);
    const body = request.method === "HEAD" || res.statusCode === 204 || res.statusCode === 304 ? null : new Uint8Array(res.rawPayload);
    return new Response(body, { status: res.statusCode, headers: out });
  },

  // Avisos de alertas de precio, diario a las 9:00 a.m. de CDMX (15:00 UTC; ver "triggers" en wrangler.jsonc).
  async scheduled(_event: unknown, env: Env, ctx: Ctx): Promise<void> {
    const app = await appFor(env);
    const secret = process.env.CRON_SECRET;
    await withPool(ctx, () =>
      app.inject({ method: "GET", url: "/cron/avisos", headers: secret ? { authorization: `Bearer ${secret}` } : {} }),
    );
  },
};
