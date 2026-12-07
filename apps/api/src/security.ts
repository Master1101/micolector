// Defensas comunes de la API: IP del visitante, límites de intentos y orígenes permitidos (CORS).
import { createHash } from "node:crypto";
import { AuthError } from "./auth.js";
import { pool } from "./db.js";
import { SITE } from "./seo.js";

type Req = { ip: string; headers: Record<string, string | string[] | undefined> };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.split(",")[0]?.trim() || undefined;

/**
 * IP real del visitante. En Vercel la pone su red en x-real-ip / x-forwarded-for (borra lo que mande el cliente);
 * fuera de Vercel esos encabezados los puede inventar cualquiera, así que se usa la conexión.
 */
export function clientIp(req: Req): string {
  if (process.env.VERCEL || process.env.CLOUDFLARE) return first(req.headers["x-real-ip"]) ?? first(req.headers["x-forwarded-for"]) ?? req.ip;
  return req.ip;
}

const hashKey = (s: string) => createHash("sha256").update(`rl|${s}`).digest("hex").slice(0, 32);

/** Suma un intento a la llave y dice cuántos lleva en la ventana actual de `windowSec` segundos. */
export async function hit(key: string, windowSec: number): Promise<number> {
  const { rows } = await pool.query<{ hits: number }>(
    `insert into rate_limits (key, bucket, hits) values ($1, to_timestamp(floor(extract(epoch from now()) / $2) * $2), 1)
     on conflict (key, bucket) do update set hits = rate_limits.hits + 1 returning hits`,
    [hashKey(key), windowSec],
  );
  // De vez en cuando se limpian las ventanas viejas (más de un día).
  if (Math.random() < 0.02) await pool.query("delete from rate_limits where bucket < now() - interval '1 day'").catch(() => {});
  return rows[0].hits;
}

/** Intentos que ya lleva la llave en la ventana actual, sin sumar. */
export async function count(key: string, windowSec: number): Promise<number> {
  const { rows } = await pool.query<{ hits: number }>(
    "select hits from rate_limits where key = $1 and bucket = to_timestamp(floor(extract(epoch from now()) / $2) * $2)",
    [hashKey(key), windowSec],
  );
  return rows[0]?.hits ?? 0;
}

export const TOO_MANY = "Demasiados intentos. Espera unos minutos y vuelve a intentar.";

/** Las pruebas de la API comparten IP y BD: ahí los límites solo se prenden si la prueba lo pide. */
const enabled = () => process.env.NODE_ENV !== "test" || process.env.RATE_LIMITS === "1";

/** Suma un intento y corta con 429 si pasa de `max` en `windowSec` segundos. */
export async function limit(key: string, max: number, windowSec: number) {
  if (!enabled()) return;
  if ((await hit(key, windowSec)) > max) throw new AuthError(429, TOO_MANY);
}

/** Corta con 429 si la llave ya llegó a `max` (sin sumar; se suma aparte, p. ej. solo cuando falla). */
export async function check(key: string, max: number, windowSec: number) {
  if (!enabled()) return;
  if ((await count(key, windowSec)) >= max) throw new AuthError(429, TOO_MANY);
}

export const failed = async (key: string, windowSec: number) => {
  if (enabled()) await hit(key, windowSec);
};

/**
 * Orígenes que pueden llamar la API desde otro dominio. La web usa /api en su mismo dominio (no necesita CORS);
 * la extensión de la PC manda desde eBay y PriceCharting; en desarrollo, localhost. CORS_ORIGIN agrega más.
 */
export function allowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true; // app del celular, curl, mismo dominio
  const extra = (process.env.CORS_ORIGIN ?? "").split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);
  if (extra.includes("*")) return true;
  const allowed = new Set([SITE, "https://micolector.vercel.app", "https://www.ebay.com", "https://www.pricecharting.com", ...extra]);
  return allowed.has(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}
