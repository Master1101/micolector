import { pool } from "../db.js";

/** Semanas que se guardan completas; lo anterior queda en un punto por mes. */
export const HISTORY_FULL_WEEKS = 26;

/**
 * Deja en un punto por mes (el primer lunes de cada mes) el historial de más de HISTORY_FULL_WEEKS semanas.
 * Así la base crece ~4 veces menos con el tiempo y las gráficas de 6 y 12 meses siguen teniendo forma.
 * El espacio que se libera lo reusa Postgres para las semanas nuevas.
 */
export async function compactHistory(): Promise<number> {
  const { rowCount } = await pool.query(
    `delete from price_history
     where week < current_date - $1::int * 7
       and extract(day from week) > 7`,
    [HISTORY_FULL_WEEKS],
  );
  return rowCount ?? 0;
}
