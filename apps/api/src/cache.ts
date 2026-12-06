// Caché de respuestas pesadas de la API pública (ver migración 021_api_cache.sql).
// Dos capas: memoria de la función (unos minutos, mientras siga viva) y la tabla api_cache (sobrevive a
// despliegues y a funciones nuevas). Si la tabla aún no existe o falla, se calcula como siempre.
import { pool } from "./db.js";

/** Lo que dura en la tabla aunque nadie la borre (la sincronización y los precios nuevos la vacían antes). */
const DB_TTL_MS = 12 * 60 * 60 * 1000;
/** Lo que dura en memoria: corto, porque otra función pudo vaciar la tabla. */
const MEM_TTL_MS = 5 * 60 * 1000;

const mem = new Map<string, { at: number; value: unknown }>();
const pending = new Map<string, Promise<unknown>>();

export async function cached<T>(key: string, compute: () => Promise<T>): Promise<T> {
  const hit = mem.get(key);
  if (hit && Date.now() - hit.at < MEM_TTL_MS) return hit.value as T;
  // Visitas al mismo tiempo esperan el mismo cálculo.
  const running = pending.get(key);
  if (running) return running as Promise<T>;
  const p = (async () => {
    try {
      const { rows } = await pool.query<{ body: T }>(
        "select body from api_cache where key = $1 and created_at > now() - make_interval(secs => $2)",
        [key, DB_TTL_MS / 1000],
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
  pending.set(key, p);
  try {
    return await p;
  } finally {
    pending.delete(key);
  }
}

/** Vacía la caché: llamar cuando cambien precios o estadísticas. */
export async function clearApiCache() {
  mem.clear();
  await pool.query("delete from api_cache").catch(() => {});
}
