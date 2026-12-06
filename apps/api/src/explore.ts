// Datos de la sección Explorar. Todo sale de tablas precalculadas en la sincronización, así que es rápido.
import { byPopularity } from "./game-rank.js";
import { pool } from "./db.js";
import { STEADY_PRICE } from "./queries.js";
import { FAN_COLS, FAN_JOIN, withBanner } from "./set-banner.js";
import { FREE_WEEKS, PERIODS, proOpen } from "./plans.js";

const LIST = 10;

/** Columnas comunes de una carta en las listas de Explorar. */
const CARD_COLS = `p.id, p.name, p.number, p.rarity, p.image_url, p.main_sub_type as sub_type,
  s.name as set_name, g.display_name as game_name, cs.market, cs.ret_1w, cs.ret_4w, cs.ret_8w,
  cs.vol, cs.avg_8w, cs.vs_avg, cs.spark`;
const CARD_FROM = `card_stats cs join products p on p.id = cs.product_id
  join sets s on s.id = p.set_id join games g on g.id = p.game_id`;

async function cards(where: string, order: string, params: unknown[]) {
  const { rows } = await pool.query(
    `select ${CARD_COLS} from ${CARD_FROM} where ${where} order by ${order}, p.id limit ${LIST}`,
    params,
  );
  return rows;
}

type Point = { week: string; value: number };

const round2 = (x: number) => Math.round(x * 100) / 100;

/** Puntos de las últimas `weeks` semanas (por fecha, más la semana de inicio con la que se compara). */
export function lastWeeks(series: Point[], weeks: number) {
  const last = series.at(-1);
  if (!last) return [];
  const from = new Date(new Date(String(last.week).slice(0, 10) + "T00:00:00Z").getTime() - weeks * 7 * 86400000)
    .toISOString().slice(0, 10);
  return series.filter((p) => String(p.week).slice(0, 10) >= from);
}

/** Cambio en % del primer al último punto. */
export function changeOf(series: Point[]) {
  const a = series[0]?.value;
  const b = series.at(-1)?.value;
  return a && b !== undefined && series.length >= 2 ? round2((Number(b) / Number(a) - 1) * 100) : null;
}

const week = (d: unknown) => (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10);

/** Índice del juego (0 = todos) y de cada mercado, con todo el historial guardado (hasta un año). */
async function loadIndex(game: number) {
  const [index, markets] = await Promise.all([
    pool.query(`select week, value from market_index where game_id = $1 order by week`, [game]),
    pool.query(
      `select g.id, g.display_name as name,
              json_agg(json_build_object('week', mi.week, 'value', mi.value) order by mi.week) as series
       from market_index mi join games g on g.id = mi.game_id
       where g.enabled group by g.id
       order by (select count(*) from products pr where pr.game_id = g.id) desc`,
    ),
  ]);
  const series: Point[] = index.rows.map((r) => ({ week: week(r.week), value: Number(r.value) }));
  return {
    series,
    markets: byPopularity(markets.rows.map((m) => ({
      id: m.id as number,
      name: m.name as string,
      series: (m.series as Point[]).map((p) => ({ week: week(p.week), value: Number(p.value) })),
    }))),
  };
}

/** Semanas de historial que hay realmente (puede ser menos que el periodo pedido). */
const weeksIn = (s: Point[]) =>
  s.length >= 2 ? Math.round((Date.parse(s.at(-1)!.week) - Date.parse(s[0].week)) / (7 * 86400000)) : 0;

/** Índice y mercados recortados a un periodo. Para 6 y 12 meses (plan Coleccionista) vía /explore/history. */
export async function getIndexHistory(game: number, weeks: number) {
  const { series, markets } = await loadIndex(game);
  const s = lastWeeks(series, weeks);
  return {
    game,
    weeks,
    history_weeks: weeksIn(series),
    index: { series: s, change: changeOf(s) },
    markets: markets.map((m) => {
      const ms = lastWeeks(m.series, weeks);
      return { id: m.id, series: ms.map((p) => p.value), change: changeOf(ms) };
    }),
  };
}

export async function getExplore(game?: number) {
  const g = game ?? 0;
  // $1 = juego (0 = todos). Las condiciones de precio evitan ruido de cartas baratas.
  const byGame = "($1::int = 0 or cs.game_id = $1)";
  const p = [g];

  const [loaded, gainers, losers, momentum, dips, blueChips, volatile, valuable, hotSets, newSets, fx] =
    await Promise.all([
      loadIndex(g),
      // STEADY_PRICE quita cartas casi sin ventas donde una sola venta movió el precio (market arriba del alto).
      // El precio de hace una semana (exacta) también debe valer US$5+: así no sale una carta de 50¢ que "subió 900%".
      cards(`${byGame} and cs.market >= 5 and cs.weeks >= 4 and cs.market / (1 + cs.ret_1w / 100) >= 5 and cs.ret_1w > 0 and ${STEADY_PRICE}`, "cs.ret_1w desc", p),
      cards(`${byGame} and cs.market >= 5 and cs.weeks >= 4 and cs.market / (1 + cs.ret_1w / 100) >= 5 and cs.ret_1w < 0 and ${STEADY_PRICE}`, "cs.ret_1w asc", p),
      // Subida sostenida: sube esta semana y ya venía subiendo antes (hace 1 semana valía más que hace 4), no es un solo brinco.
      cards(`${byGame} and cs.market >= 10 and cs.market / (1 + cs.ret_4w / 100) >= 10 and cs.ret_1w > 0 and cs.ret_4w > cs.ret_1w + 2 and ${STEADY_PRICE}`, "cs.ret_4w desc", p),
      // Debajo de su promedio de 8 semanas, con historial completo y sin ser cartas locas.
      cards(`${byGame} and cs.market >= 10 and cs.weeks >= 8 and cs.vs_avg < 0 and cs.vol < 15`, "cs.vs_avg asc", p),
      // Cartas caras y estables: menor volatilidad entre las de US$100+. vol 0 = sin ventas (precio congelado), se excluye.
      cards(`${byGame} and cs.market >= 100 and cs.weeks >= 8 and cs.vol >= 0.5`, "cs.vol asc, cs.market desc", p),
      cards(`${byGame} and cs.market >= 10 and cs.weeks >= 8 and cs.vol is not null`, "cs.vol desc", p),
      cards(byGame, "cs.market desc", p),
      pool.query(
        `select s.id, s.name, s.published_on, g.display_name as game_name, ss.value, ss.change_pct, ss.cards,
                tp.image_url as top_image, tp.name as top_name, ${FAN_COLS}
         from set_stats ss join sets s on s.id = ss.set_id join games g on g.id = ss.game_id
         left join products tp on tp.id = ss.top_product
         ${FAN_JOIN}
         where ($1::int = 0 or ss.game_id = $1) and ss.value >= 500 and ss.change_pct is not null
         order by ss.change_pct desc limit ${LIST}`,
        p,
      ),
      pool.query(
        `select s.id, s.name, s.published_on, g.display_name as game_name, ss.value, ss.change_pct, ss.cards,
                tp.image_url as top_image, tp.name as top_name, tp.main_market as top_market, ${FAN_COLS}
         from set_stats ss join sets s on s.id = ss.set_id join games g on g.id = ss.game_id
         left join products tp on tp.id = ss.top_product
         ${FAN_JOIN}
         where ($1::int = 0 or ss.game_id = $1) and s.published_on <= current_date and ss.cards >= 20
           -- TCGplayer pone la fecha del día a sets viejos que siguen creciendo (promos, reimpresiones):
           -- si más de 10 sets "salieron" el mismo día, esa fecha no es un lanzamiento real.
           and s.published_on not in (select published_on from sets where published_on is not null group by 1 having count(*) > 10)
         order by s.published_on desc limit ${LIST}`,
        p,
      ),
      pool.query(`select currency, rate, updated_at from fx_rates`),
    ]);

  // La respuesta pública (cacheada en el CDN) solo lleva el periodo gratis más largo (un mes).
  // 6 y 12 meses se piden aparte a /explore/history, que revisa el plan.
  const series = lastWeeks(loaded.series, FREE_WEEKS);
  const last = series.at(-1)?.value;
  const change = (weeksBack: number) => {
    const prev = series.at(-1 - weeksBack)?.value;
    return last !== undefined && prev ? round2((last / prev - 1) * 100) : null;
  };

  return {
    game: g,
    periods: PERIODS.map(({ key, label, weeks, pro }) => ({ key, label, weeks, pro })),
    pro_open: proOpen(),
    history_weeks: weeksIn(loaded.series),
    index: { series, change_1w: change(1), change_4w: change(4), change_8w: changeOf(series) },
    markets: loaded.markets.map((m) => {
      const s = lastWeeks(m.series, FREE_WEEKS).map((x) => x.value);
      return {
        id: m.id,
        name: m.name,
        series: s,
        change_1w: s.length >= 2 ? round2((s.at(-1)! / s.at(-2)! - 1) * 100) : null,
        change_8w: s.length >= 2 ? round2((s.at(-1)! / s[0] - 1) * 100) : null,
      };
    }),
    gainers,
    losers,
    momentum,
    dips,
    blue_chips: blueChips,
    volatile,
    valuable,
    hot_sets: withBanner(hotSets.rows),
    new_sets: withBanner(newSets.rows),
    fx: Object.fromEntries(fx.rows.map((r) => [r.currency, { rate: Number(r.rate), updated_at: r.updated_at }])),
  };
}
