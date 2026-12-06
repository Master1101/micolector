import { pool } from "../db.js";
import { clearApiCache } from "../cache.js";

/** Precio mínimo para guardar historial semanal. */
export const HISTORY_MIN_MARKET = 1;

/**
 * Copia a products el precio principal (prefiere Normal) y su cambio semanal.
 * Sin ventas (market vacío) usa el listado más barato (low) y lo marca con main_listed,
 * salvo que la carta ya tenga precio de ventas de eBay.
 */
export async function refreshMainPrices() {
  const res = await pool.query(
    `update products p set main_sub_type = x.sub_type, main_market = x.price, main_change_pct = x.change_pct,
            main_listed = x.listed
     from (
       select distinct on (product_id) product_id, sub_type,
              coalesce(market, low) as price, (market is null and low is not null) as listed,
              case when market is null then null else change_pct end as change_pct
       from prices_current where source = 'tcgplayer'
       order by product_id, (market is null), (coalesce(market, low) is null), (sub_type = 'Normal') desc,
                coalesce(market, low) desc
     ) x
     where p.id = x.product_id
       -- Una venta real de eBay (la pone ebay-queue) vale más que un listado o que nada.
       and (x.price is not null and not x.listed or not exists (
             select 1 from prices_current e where e.product_id = p.id and e.source in ('ebay', 'pricecharting') and e.sub_type = 'Normal' and e.market is not null))
       and (p.main_sub_type is distinct from x.sub_type or p.main_market is distinct from x.price
            or p.main_change_pct is distinct from x.change_pct or p.main_listed is distinct from x.listed)`,
  );
  // Precios nuevos: las respuestas guardadas de Explorar y la lista de juegos ya no sirven.
  await clearApiCache();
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
