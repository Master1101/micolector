import { pool } from "../db.js";

/** Precio mínimo para guardar historial semanal. */
export const HISTORY_MIN_MARKET = 1;

/** Copia a products el precio principal (prefiere Normal) y su cambio semanal. */
export async function refreshMainPrices() {
  const res = await pool.query(
    `update products p set main_sub_type = x.sub_type, main_market = x.market, main_change_pct = x.change_pct
     from (
       select distinct on (product_id) product_id, sub_type, market, change_pct
       from prices_current where source = 'tcgplayer'
       order by product_id, (market is null), (sub_type = 'Normal') desc, market desc
     ) x
     where p.id = x.product_id
       and (p.main_sub_type is distinct from x.sub_type or p.main_market is distinct from x.market
            or p.main_change_pct is distinct from x.change_pct)`,
  );
  return res.rowCount ?? 0;
}

/** Donde no hay precio anterior, lo toma del historial de la semana pasada. */
export async function fillPrevFromHistory(week: string) {
  const res = await pool.query(
    `update prices_current c set market_prev = h.market
     from price_history h
     where c.market_prev is null and h.product_id = c.product_id and h.sub_type = c.sub_type
       and h.source = c.source and h.week = $1::date - 7`,
    [week],
  );
  return res.rowCount ?? 0;
}
