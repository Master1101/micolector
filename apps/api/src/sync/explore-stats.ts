// Estadísticas de la sección Explorar: rendimiento y riesgo por carta, índice de mercado por juego,
// valor de cada set y tipo de cambio. Se recalculan al final de la sincronización y del backfill.
import { pool } from "../db.js";

/** Semanas de historial que usan las estadísticas (la actual + 8 anteriores). */
const WEEKS = 9;
/** Semanas del índice de mercado: un año más la semana base, para las gráficas de 6 y 12 meses. */
const INDEX_WEEKS = 53;

export async function refreshCardStats() {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("delete from card_stats");
    const res = await client.query(
      `insert into card_stats (product_id, game_id, market, ret_1w, ret_4w, ret_8w, vol, avg_8w, vs_avg, weeks, spark)
       with latest as (select max(week) as week from price_history),
       h as (
         select h.product_id, p.game_id, h.week, h.market
         from price_history h
         join products p on p.id = h.product_id and p.is_card and h.sub_type = p.main_sub_type
         where h.source = 'tcgplayer' and h.week > (select week from latest) - ${WEEKS * 7}
       ),
       -- Solo semanas consecutivas: si falta una semana en el historial, ese salto no cuenta como "1 semana".
       r as (
         select product_id, week, market,
                lag(market) over (partition by product_id order by week) as prev_market,
                lag(week) over (partition by product_id order by week) as prev_week
         from h
       ),
       v as (
         select product_id, stddev_samp(ln(market / prev_market)) as sd
         from r where prev_week = week - 7 group by product_id
       ),
       a as (
         select product_id, min(game_id) as game_id, array_agg(market order by week) as arr,
                count(*)::int as n, avg(market) as avg, max(week) as last_week,
                -- Precio exacto de hace 1, 4 y 8 semanas (por fecha, no por posición en el arreglo).
                max(market) filter (where week = (select week from latest) - 7) as p1,
                max(market) filter (where week = (select week from latest) - 28) as p4,
                max(market) filter (where week = (select week from latest) - 56) as p8
         from h group by product_id
       )
       select a.product_id, a.game_id, a.arr[a.n],
              round((a.arr[a.n] / a.p1 - 1) * 100, 2),
              round((a.arr[a.n] / a.p4 - 1) * 100, 2),
              round((a.arr[a.n] / a.p8 - 1) * 100, 2),
              round(v.sd * 100, 2),
              round(a.avg, 2),
              round((a.arr[a.n] / a.avg - 1) * 100, 2),
              a.n, a.arr
       from a left join v using (product_id)
       where a.last_week = (select week from latest)`,
    );
    await client.query("commit");
    return res.rowCount ?? 0;
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    client.release();
  }
}

/**
 * Índice encadenado ponderado por valor: cada semana compara las mismas cartas que tenían precio la semana
 * anterior (suma actual / suma anterior). Así un set nuevo no "infla" el índice. Base 100.
 */
export function chainIndex(rows: { week: string; cur: number; prv: number; n: number }[]) {
  const sorted = [...rows].sort((a, b) => a.week.localeCompare(b.week));
  const out: { week: string; value: number; cards: number }[] = [];
  let value = 100;
  for (const r of sorted) {
    if (out.length === 0) {
      // Primera semana con par: se registra también la semana base.
      const base = new Date(new Date(r.week + "T00:00:00Z").getTime() - 7 * 86400000).toISOString().slice(0, 10);
      out.push({ week: base, value: 100, cards: r.n });
    }
    if (r.prv > 0) value = value * (r.cur / r.prv);
    out.push({ week: r.week, value: Math.round(value * 100) / 100, cards: r.n });
  }
  return out;
}

export async function refreshMarketIndex() {
  const { rows } = await pool.query<{ game_id: number | null; week: string; cur: string; prv: string; n: number }>(
    `select p.game_id, h.week::text as week, sum(h.market) as cur, sum(prev.market) as prv, count(*)::int as n
     from price_history h
     join price_history prev on prev.product_id = h.product_id and prev.sub_type = h.sub_type
       and prev.source = h.source and prev.week = h.week - 7
     join products p on p.id = h.product_id and p.is_card
     where h.week > (select max(week) from price_history) - ${INDEX_WEEKS * 7}
     group by grouping sets ((p.game_id, h.week), (h.week))`,
  );
  const byGame = new Map<number, { week: string; cur: number; prv: number; n: number }[]>();
  for (const r of rows) {
    const g = r.game_id ?? 0;
    if (!byGame.has(g)) byGame.set(g, []);
    byGame.get(g)!.push({ week: r.week, cur: Number(r.cur), prv: Number(r.prv), n: r.n });
  }
  const all = [...byGame.entries()].flatMap(([game_id, list]) => chainIndex(list).map((x) => ({ game_id, ...x })));
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("delete from market_index");
    await client.query(
      `insert into market_index (game_id, week, value, cards)
       select game_id, week, value, cards from jsonb_to_recordset($1::jsonb)
         as x(game_id int, week date, value numeric, cards int)`,
      [JSON.stringify(all)],
    );
    await client.query("commit");
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    client.release();
  }
  return all.length;
}

export async function refreshSetStats() {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("delete from set_stats");
    const res = await client.query(
      `insert into set_stats (set_id, game_id, value, value_prev, change_pct, cards, top_product)
       select set_id, game_id, value, value_prev,
              case when value_prev > 0 then round((value / value_prev - 1) * 100, 2) end, cards, top_product
       from (
         select p.set_id, min(p.game_id) as game_id, sum(p.main_market) as value,
                sum(case when p.main_change_pct > -100 then p.main_market / (1 + p.main_change_pct / 100)
                         else p.main_market end) as value_prev,
                count(*)::int as cards,
                (array_agg(p.id order by p.main_market desc))[1] as top_product
         from products p
         where p.is_card and p.main_market is not null and not p.main_listed
         group by p.set_id
       ) s`,
    );
    await client.query("commit");
    return res.rowCount ?? 0;
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    client.release();
  }
}

/** Tipo de cambio USD→MXN (Banco Central Europeo vía Frankfurter). Si falla, se queda el anterior. */
export async function refreshFx() {
  const urls = [
    "https://api.frankfurter.dev/v1/latest?base=USD&symbols=MXN",
    "https://api.frankfurter.app/latest?from=USD&to=MXN",
  ];
  for (const url of urls) {
    try {
      const res = await fetch(url, { headers: { "user-agent": "micolector-sync/0.1" } });
      if (!res.ok) continue;
      const body = (await res.json()) as { rates?: { MXN?: number } };
      const rate = body.rates?.MXN;
      if (typeof rate === "number" && rate > 0) {
        await pool.query(
          `insert into fx_rates (currency, rate, updated_at) values ('MXN', $1, now())
           on conflict (currency) do update set rate = excluded.rate, updated_at = now()`,
          [rate],
        );
        return rate;
      }
    } catch {
      // se intenta la siguiente fuente
    }
  }
  console.warn("no se pudo actualizar el tipo de cambio; se conserva el anterior");
  return null;
}

export async function refreshExploreStats() {
  const cards = await refreshCardStats();
  const index = await refreshMarketIndex();
  const sets = await refreshSetStats();
  const fx = await refreshFx();
  console.log(`explorar: ${cards} cartas con estadísticas, ${index} puntos de índice, ${sets} sets, MXN=${fx ?? "sin cambio"}`);
}
