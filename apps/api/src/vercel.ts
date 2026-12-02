// Entrada para Vercel: sirve la API de Fastify bajo /api/* en el mismo dominio que la web.
// scripts/vercel-build.mjs la empaqueta en una sola función.
import type { IncomingMessage, ServerResponse } from "node:http";
import { buildApp } from "./app.js";

const ready = buildApp().then(async (app) => {
  await app.ready();
  return app;
});

/** Convierte la URL que llega a la función en la ruta interna de la API (sin /api). */
export function apiPath(rawUrl: string): string {
  const url = new URL(rawUrl, "http://x");
  const routed = url.searchParams.get("__path");
  url.searchParams.delete("__path");
  const path = routed !== null ? "/" + routed.replace(/^\/+/, "") : url.pathname.replace(/^\/api(?=\/|$)/, "") || "/";
  const qs = url.searchParams.toString();
  return path + (qs ? `?${qs}` : "");
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const app = await ready;
  req.url = apiPath(req.url ?? "/");
  app.server.emit("request", req, res);
}
