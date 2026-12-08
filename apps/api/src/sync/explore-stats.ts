// Estadísticas de la sección Explorar: rendimiento y riesgo por carta, índice de mercado por juego,
// valor de cada set y tipo de cambio. Se recalculan al final de la sincronización y del backfill.
import { clearApiCache } from "../cache.js";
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
    `with chosen as (
       select distinct on (p.id, ph.sub_type, ph.week)
              p.id as product_id, p.game_id, ph.sub_type, ph.week, ph.market
       from price_history ph join products p on p.id = ph.product_id and p.is_card
       where ph.market is not null and ph.source in ('tcgplayer', 'ebay', 'pricecharting')
         and ph.week > (select max(week) from price_history) - ${INDEX_WEEKS * 7}
       order by p.id, ph.sub_type, ph.week,
         case when ph.sub_type = 'Normal' and p.game_id in (85, 1063, 1068, 1080, 1081, 1086) and ph.source = 'ebay' then 0
              when ph.sub_type = 'Normal' and p.game_id in (85, 1063, 1068, 1080, 1081, 1086) and ph.source = 'pricecharting' then 1
              when ph.sub_type = 'Normal' and ph.source = 'tcgplayer' then 0
              when ph.sub_type <> 'Normal' and ph.source = 'ebay' then 0 else 2 end
     ), paired as (
       select cur.game_id, cur.week, cur.market, prev.market as previous_market
       from chosen cur join chosen prev on prev.product_id = cur.product_id and prev.sub_type = cur.sub_type
         and prev.week = cur.week - 7
     )
     select game_id, week::text as week, sum(market) as cur, sum(previous_market) as prv, count(*)::int as n
     from paired group by grouping sets ((game_id, week), (week))`,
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

/** Monedas que no publica el Banco Central Europeo y que interesan en Latinoamérica (vienen de ExchangeRate-API). */
export const EXTRA_CURRENCIES = ["ARS", "CLP", "COP", "PEN", "UYU", "CRC", "GTQ", "DOP", "BOB", "PYG"];

async function fetchRates(url: string, pick: (body: any) => Record<string, number> | undefined) {
  try {
    const res = await fetch(url, { headers: { "user-agent": "tcghits-sync/0.1" } });
    if (!res.ok) return {};
    const rates = pick(await res.json()) ?? {};
    return Object.fromEntries(Object.entries(rates).filter(([c, r]) => /^[A-Z]{3}$/.test(c) && typeof r === "number" && r > 0));
  } catch {
    return {};
  }
}

/**
 * Tipos de cambio por 1 USD para el selector de moneda. Primero el Banco Central Europeo (vía Frankfurter, ~30 monedas);
 * las de Latinoamérica que el BCE no publica vienen de ExchangeRate-API (open.er-api.com, gratis con atribución).
 * Si una fuente falla, se quedan los tipos anteriores. Devuelve el de MXN (o null si no cambió).
 */
export async function refreshFx() {
  let rates: Record<string, number> = await fetchRates("https://api.frankfurter.dev/v1/latest?base=USD", (b) => b.rates);
  if (!rates.MXN) rates = { ...(await fetchRates("https://api.frankfurter.app/latest?from=USD", (b) => b.rates)), ...rates };
  const extra = await fetchRates("https://open.er-api.com/v6/latest/USD", (b) => (b.result === "success" ? b.rates : undefined));
  for (const c of EXTRA_CURRENCIES) if (extra[c] && !rates[c]) rates[c] = extra[c];
  // Si el BCE no respondió, el peso también puede venir de la segunda fuente.
  if (!rates.MXN && extra.MXN) rates.MXN = extra.MXN;
  delete rates.USD;
  const entries = Object.entries(rates).filter(([, r]) => r < 1e8);
  if (!entries.length) {
    console.warn("no se pudo actualizar el tipo de cambio; se conserva el anterior");
    return null;
  }
  await pool.query(
    `insert into fx_rates (currency, rate, updated_at)
     select c, r, now() from unnest($1::text[], $2::numeric[]) as t(c, r)
     on conflict (currency) do update set rate = excluded.rate, updated_at = now()`,
    [entries.map(([c]) => c), entries.map(([, r]) => r)],
  );
  return rates.MXN ?? null;
}

export async function refreshExploreStats() {
  const cards = await refreshCardStats();
  const index = await refreshMarketIndex();
  const sets = await refreshSetStats();
  const fx = await refreshFx();
  await clearApiCache();
  console.log(`explorar: ${cards} cartas con estadísticas, ${index} puntos de índice, ${sets} sets, MXN=${fx ?? "sin cambio"}`);
}
