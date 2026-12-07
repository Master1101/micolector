// Caché de respuestas pesadas de la API pública (ver migración 021_api_cache.sql).
// Dos capas: memoria de la función (unos minutos, mientras siga viva) y la tabla api_cache (sobrevive a
// despliegues y a funciones nuevas). Si la tabla aún no existe o falla, se calcula como siempre.
import { pool } from "./db.js";

/** Lo que dura en la tabla aunque nadie la borre (la sincronización y los precios nuevos la vacían antes). */
// En Cloudflare dura 8 días: el sync (en la PC, sin límite de CPU) la vuelve a armar cada semana con warmCache().
const dbTtlMs = () => (process.env.CLOUDFLARE ? 8 * 24 : 12) * 60 * 60 * 1000;
/** Lo que dura en memoria: corto, porque otra función pudo vaciar la tabla. */
const MEM_TTL_MS = 5 * 60 * 1000;

const mem = new Map<string, { at: number; value: unknown }>();
const pending = new Map<string, Promise<unknown>>();

export async function cached<T>(key: string, compute: () => Promise<T>): Promise<T> {
  const hit = mem.get(key);
  if (hit && Date.now() - hit.at < MEM_TTL_MS) return hit.value as T;
  // Visitas al mismo tiempo esperan el mismo cálculo (en Cloudflare no: una visita no puede esperar la conexión de otra).
  const share = !process.env.CLOUDFLARE;
  const running = share ? pending.get(key) : undefined;
  if (running) return running as Promise<T>;
  const p = (async () => {
    try {
      const { rows } = await pool.query<{ body: T }>(
        "select body from api_cache where key = $1 and created_at > now() - make_interval(secs => $2)",
        [key, dbTtlMs() / 1000],
      );
      if (rows[0]) {
        mem.set(key, { at: Date.now(), value: rows[0].body });
        return rows[0].body;
      }
    } catch {
      // sin tabla (migración pendiente) o sin conexión: se calcula abajo
    }
    const value = await compute();
    mem.set(key, { at: Date.now(), value });
    pool
      .query(
        `insert into api_cache (key, body) values ($1, $2)
         on conflict (key) do update set body = excluded.body, created_at = now()`,
        [key, JSON.stringify(value)],
      )
      .catch(() => {});
    return value;
  })();
  if (share) pending.set(key, p);
  try {
    return await p;
  } finally {
    pending.delete(key);
  }
}

/** Vacía la caché: llamar cuando cambien precios o estadísticas. */
export async function clearApiCache() {
  mem.clear();
  // En Cloudflare (precios de eBay/PriceCharting que llegan a la API) no se borra: volver a armar Explorar o los
  // mapas del sitio pasa de los 10 ms de CPU por visita. Se queda la versión anterior hasta el siguiente sync.
  if (process.env.CLOUDFLARE) return;
  await pool.query("delete from api_cache").catch(() => {});
}
