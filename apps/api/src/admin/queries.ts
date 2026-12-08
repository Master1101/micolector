// Consultas del panel de admin. Todas corren dentro de una transacción de SOLO LECTURA: el panel no puede cambiar nada.
import pg from "pg";

pg.types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));
pg.types.setTypeParser(20, (v) => (v === null ? null : Number(v)));
pg.types.setTypeParser(1082, (v) => v);

const TZ = "America/Mexico_City";
let pool: pg.Pool;

export function connect(url: string) {
  pool = new pg.Pool({ connectionString: url, max: 4, idleTimeoutMillis: 30_000 });
  pool.on("error", () => {});
}

async function q<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  const c = await pool.connect();
  try {
    await c.query("begin transaction read only");
    await c.query("set local statement_timeout = '25s'");
    const { rows } = await c.query(sql, params);
    await c.query("commit");
    return rows as T[];
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

/** ¿Ya existe la tabla visits? (si aún no se publica la migración 025, el panel enseña solo lo que hay). */
let hasVisits: boolean | null = null;
async function visitsReady() {
  if (hasVisits) return true;
  const r = await q<{ ok: boolean }>(`select to_regclass('public.visits') is not null as ok`);
  hasVisits = r[0].ok;
  return hasVisits;
}

export async function live() {
  if (!(await visitsReady())) return { ready: false };
  const [now] = await q<{ v5: number; v30: number; views5: number; today: number; todayViews: number }>(
    `select count(distinct visitor) filter (where ts > now() - interval '5 minutes')::int as v5,
            count(distinct visitor) filter (where ts > now() - interval '30 minutes')::int as v30,
            count(*) filter (where ts > now() - interval '5 minutes')::int as views5,
            count(distinct visitor) filter (where (ts at time zone $1)::date = (now() at time zone $1)::date)::int as today,
            count(*) filter (where (ts at time zone $1)::date = (now() at time zone $1)::date)::int as "todayViews"
     from visits where ts > now() - interval '26 hours'`,
    [TZ],
  );
  const pages = await q(
    `select route, count(*)::int as visitors from (
       select distinct on (visitor) visitor, route from visits where ts > now() - interval '5 minutes' order by visitor, ts desc
     ) x group by route order by visitors desc`,
  );
  const where = await q(
    `select coalesce(country, '??') as country, device, count(distinct visitor)::int as visitors
     from visits where ts > now() - interval '5 minutes' group by 1, 2 order by 3 desc`,
  );
  const minutes = await q(
    `select extract(epoch from date_trunc('minute', ts))::bigint * 1000 as t, count(*)::int as views, count(distinct visitor)::int as visitors
     from visits where ts > now() - interval '30 minutes' group by 1 order by 1`,
  );
  const feed = await q(
    `select ts, route, country, device, source, is_new, logged from visits order by ts desc limit 25`,
  );
  return { ready: true, now, pages, where, minutes, feed };
}

export async function traffic(days: number) {
  const ready = await visitsReady();
  const daily = await q(
    `with d as (select generate_series((now() at time zone $2)::date - ($1::int - 1), (now() at time zone $2)::date, '1 day')::date as day),
     pv as (select day, sum(views)::int as views from page_views where day > current_date - ($1::int + 1) group by day)
     ${ready ? `, v as (
       select (ts at time zone $2)::date as day, count(*)::int as views, count(distinct visitor)::int as visitors,
              count(distinct visitor) filter (where is_new)::int as nuevos,
              count(distinct visitor) filter (where logged)::int as con_cuenta
       from visits where ts > now() - make_interval(days => $1::int + 1) group by 1)` : ""}
     , u as (select (created_at at time zone $2)::date as day, count(*)::int as cuentas from users
             where created_at > now() - make_interval(days => $1::int + 1) group by 1)
     select to_char(d.day, 'YYYY-MM-DD') as day, coalesce(${ready ? "v.views, " : ""}pv.views, 0) as views,
            ${ready ? "coalesce(v.visitors, 0) as visitors, coalesce(v.nuevos, 0) as nuevos, coalesce(v.con_cuenta, 0) as con_cuenta," : "null as visitors, null as nuevos, null as con_cuenta,"}
            coalesce(u.cuentas, 0) as cuentas
     from d left join pv on pv.day = d.day ${ready ? "left join v on v.day = d.day" : ""} left join u on u.day = d.day
     order by d.day`,
    [days, TZ],
  );
  const routes = await q(
    `select route, sum(views)::int as views from page_views where day > current_date - $1::int group by route order by views desc`,
    [days],
  );
  if (!ready) return { ready, days, daily, routes };
  const since = `ts > now() - make_interval(days => $1::int)`;
  const vroutes = await q(`select route, count(*)::int as views from visits where ${since} group by 1 order by 2 desc`, [days]);
  const hours = await q(
    `select extract(hour from ts at time zone $2)::int as hour,
            count(*) filter (where (ts at time zone $2)::date = (now() at time zone $2)::date)::int as today,
            round(count(*)::numeric / $1, 1) as avg
     from visits where ${since} group by 1 order by 1`,
    [days, TZ],
  );
  const weekdays = await q(
    `select extract(isodow from ts at time zone $2)::int as dow, extract(hour from ts at time zone $2)::int as hour, count(*)::int as views
     from visits where ${since} group by 1, 2`,
    [days, TZ],
  );
  // Una entrada = un visitante en un día; el origen es el dominio con el que llegó ese día (o Directo).
  const sources = await q(
    `select coalesce(src, 'Directo') as source, count(*)::int as visitors from (
       select (ts at time zone $2)::date, visitor, max(source) as src from visits where ${since} group by 1, 2
     ) x group by 1 order by 2 desc limit 30`,
    [days, TZ],
  );
  const dim = (col: string) =>
    q(`select coalesce(${col}::text, '??') as k, count(distinct (visitor, (ts at time zone $2)::date))::int as visitors
       from visits where ${since} group by 1 order by 2 desc limit 25`, [days, TZ]);
  const [countries, devices, langs] = await Promise.all([dim("country"), dim("device"), dim("lang")]);
  const [totals] = await q(
    `select count(*)::int as views, count(distinct (visitor, (ts at time zone $2)::date))::int as visitors,
            count(distinct (visitor, (ts at time zone $2)::date)) filter (where is_new)::int as nuevos,
            round(count(*)::numeric / greatest(count(distinct (visitor, (ts at time zone $2)::date)), 1), 1) as pages_per_visit
     from visits where ${since}`,
    [days, TZ],
  );
  return { ready, days, daily, routes: vroutes.length ? vroutes : routes, hours, weekdays, sources, countries, devices, langs, totals };
}

export async function users() {
  const [totals] = await q(
    `select count(*)::int as total,
            count(*) filter (where created_at > now() - interval '1 day')::int as d1,
            count(*) filter (where created_at > now() - interval '7 days')::int as d7,
            count(*) filter (where created_at > now() - interval '30 days')::int as d30,
            count(*) filter (where plan <> 'free')::int as pagan,
            (select count(distinct user_id)::int from sessions where expires_at > now()) as con_sesion,
            (select count(distinct user_id)::int from sessions where created_at > now() - interval '7 days') as entraron_7d,
            (select count(distinct user_id)::int from portfolio_items) as con_portafolio,
            (select coalesce(sum(quantity), 0)::int from portfolio_items) as cartas_guardadas
     from users`,
  );
  const latest = await q(
    `select u.id, u.email, u.name, u.plan, u.created_at,
            (select max(created_at) from sessions s where s.user_id = u.id) as ultima_sesion,
            (select count(*)::int from portfolios p where p.user_id = u.id) as portafolios,
            (select coalesce(sum(quantity), 0)::int from portfolio_items i where i.user_id = u.id) as cartas
     from users u order by u.created_at desc limit 100`,
  );
  return { totals, latest };
}

let catalogCache: { at: number; data: unknown } | null = null;
export async function catalog(force = false) {
  if (!force && catalogCache && Date.now() - catalogCache.at < 10 * 60_000) return catalogCache.data;
  const games = await q(
    `with psa as (
       select product_id, bool_or(sub_type = 'PSA 10') as p10, bool_or(sub_type = 'PSA 9') as p9
       from prices_current where sub_type in ('PSA 10', 'PSA 9') group by product_id)
     select g.id, g.display_name as game,
            count(*) filter (where p.is_card)::int as cartas,
            count(*) filter (where p.is_card and p.main_market is not null and not p.main_listed)::int as con_precio,
            count(*) filter (where p.is_card and p.main_listed)::int as solo_listado,
            count(*) filter (where p.is_card and p.main_market is null)::int as sin_precio,
            count(*) filter (where p.is_card and psa.p10)::int as psa10,
            count(*) filter (where p.is_card and psa.p9)::int as psa9,
            count(*) filter (where p.is_card and coalesce(psa.p10, false) = false and coalesce(psa.p9, false) = false)::int as sin_psa,
            count(*) filter (where not p.is_card)::int as sellado,
            count(*) filter (where not p.is_card and p.main_market is null)::int as sellado_sin_precio
     from products p join games g on g.id = p.game_id left join psa on psa.product_id = p.id
     where g.enabled group by g.id, g.display_name order by cartas desc`,
  );
  // Lo que más importa: cartas que alguien tiene en su portafolio y no tienen precio o PSA.
  const portfolioNoPrice = await q(
    `select p.id, p.name, p.number, g.display_name as game, s.name as set, count(distinct i.user_id)::int as usuarios, sum(i.quantity)::int as copias
     from portfolio_items i join products p on p.id = i.product_id join games g on g.id = p.game_id join sets s on s.id = p.set_id
     where p.main_market is null group by p.id, g.display_name, s.name order by usuarios desc, copias desc limit 50`,
  );
  const valuableNoPsa = await q(
    `select p.id, p.name, p.number, g.display_name as game, s.name as set, p.main_market as precio
     from products p join games g on g.id = p.game_id join sets s on s.id = p.set_id
     where p.is_card and g.enabled and p.main_market >= 20 and not p.main_listed
       and not exists (select 1 from prices_current c where c.product_id = p.id and c.sub_type = 'PSA 10')
     order by p.main_market desc limit 50`,
  );
  const data = { at: new Date().toISOString(), games, portfolioNoPrice, valuableNoPsa };
  catalogCache = { at: Date.now(), data };
  return data;
}

export async function health() {
  const syncs = await q(
    `select distinct on (source) source, status, started_at, finished_at,
            extract(epoch from (finished_at - started_at))::int as segundos, left(error, 300) as error
     from sync_runs order by source, started_at desc`,
  );
  const [db] = await q(`select pg_database_size(current_database())::bigint as bytes`);
  const tables = await q(
    `select relname as tabla, pg_total_relation_size(c.oid)::bigint as bytes
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' order by 2 desc limit 8`,
  );
  const errors = await q(
    `select source, message, route, count, first_seen, last_seen from app_errors
     where last_seen > now() - interval '7 days' order by last_seen desc limit 20`,
  );
  const [ebay] = await q(
    `select count(*) filter (where fetched_at > now() - interval '7 days')::int as leidas_7d,
            count(*) filter (where fetched_at is null)::int as en_cola,
            count(*) filter (where status = 'blocked')::int as bloqueadas,
            max(fetched_at) as ultima
     from ebay_sales`,
  );
  const support = await q(
    `select id, created_at, email, topic, left(message, 300) as message from support_messages
     where status = 'nuevo' order by created_at desc limit 20`,
  );
  return { syncs, db, tables, errors, ebay, support };
}

export async function pricingDecisions(limit = 200) {
  const decisions = await q(
    `select d.product_id, p.name, p.number, g.display_name as game, s.name as set_name,
            d.sub_type, d.winner_source, d.winner_price::float8 as winner_price, d.winner_date,
            d.reason, d.candidates, d.decided_at
       from price_decisions d join products p on p.id = d.product_id
       join games g on g.id = p.game_id join sets s on s.id = p.set_id
      order by d.decided_at desc limit $1`, [Math.min(Math.max(limit, 1), 500)],
  );
  const errors = await q(
    `select e.id, e.product_id, coalesce(p.name, '—') as name, e.source, e.stage, e.message,
            e.created_at, e.resolved_at
       from pricing_errors e left join products p on p.id = e.product_id
      where e.resolved_at is null order by e.created_at desc limit $1`, [Math.min(Math.max(limit, 1), 500)],
  );
  return { decisions, errors };
}
