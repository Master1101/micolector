// Reemplazo de @fastify/cors para mini-fastify.ts (Cloudflare Workers): guarda la regla de orígenes y
// mini-fastify la aplica en cada petición, igual que el plugin original (incluido el preflight OPTIONS).
import type { MiniFastify } from "./mini-fastify.js";

export default function cors(app: MiniFastify, opts: { origin?: MiniFastify["cors"] extends infer C ? C extends { origin?: infer O } ? O : never : never }) {
  app.cors = { origin: opts.origin };
}
