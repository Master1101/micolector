import { pool } from "./db.js";

export const SORTS = ["relevance", "price_desc", "price_asc", "change_desc", "change_asc", "name", "newest"] as const;
export type Sort = (typeof SORTS)[number];

export interface SearchParams {
  q?: string;
  game?: number;
  set?: number;
  rarity?: string;
  variant?: string;
  cardsOnly?: boolean;
  minPrice?: number;
  maxPrice?: number;
  sort?: Sort;
  limit?: number;
  offset?: number;
}

/** Separa la búsqueda en términos; cada término debe aparecer en el nombre o número. */
export function searchTerms(q: string): string[] {
  return q
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/[%_\\]/g, ""))
    .filter(Boolean)
    .slice(0, 8);
}

/** Para ordenar por cambio se ignoran cartas baratas (un +300% en una carta de 50¢ no dice nada). */
export const CHANGE_MIN_PRICE = 5;

export async function searchProducts(p: SearchParams) {
  const terms = searchTerms(p.q ?? "");
  const sort: Sort = p.sort ?? (terms.length ? "relevance" : "price_desc");
  const params: unknown[] = [];
  const add = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };
  const where: string[] = [];

  for (const t of terms) where.push(`p.search_text like lower(f_unaccent(${add(`%${t}%`)}))`);
  if (p.game) where.push(`p.game_id = ${add(p.game)}`);
  if (p.set) where.push(`p.set_id = ${add(p.set)}`);
  if (p.rarity) where.push(`p.rarity = ${add(p.rarity)}`);
  if (p.variant) {
    where.push(`exists (select 1 from prices_current c where c.product_id = p.id and c.sub_type = ${add(p.variant)})`);
  }
  if (p.cardsOnly) where.push("p.is_card");
  if (p.minPrice !== undefined) where.push(`p.main_market >= ${add(p.minPrice)}`);
  if (p.maxPrice !== undefined) where.push(`p.main_market <= ${add(p.maxPrice)}`);
  if (sort === "change_desc" || sort === "change_asc") {
    where.push("p.main_change_pct is not null");
    if (p.minPrice === undefined) where.push(`p.main_market >= ${CHANGE_MIN_PRICE}`);
  }

  // El texto completo solo se usa para ordenar por relevancia (Postgres no acepta parámetros sin usar).
  const qParam = sort === "relevance" && terms.length ? add(terms.join(" ")) : null;
  const order: Record<Sort, string> = {
    relevance: qParam
      ? `(p.search_text like lower(f_unaccent(${qParam})) || '%') desc,
         word_similarity(lower(f_unaccent(${qParam})), p.search_text) desc,
         p.is_card desc, p.main_market desc nulls last`
      : "p.main_market desc nulls last",
    price_desc: "p.main_market desc nulls last",
    price_asc: "p.main_market asc nulls last",
    change_desc: "p.main_change_pct desc",
    change_asc: "p.main_change_pct asc",
    name: "p.name asc",
    newest: "s.published_on desc nulls last, p.number asc nulls last",
  };

  const limit = add(Math.min(Math.max(p.limit ?? 30, 1), 100));
  const offset = add(Math.max(p.offset ?? 0, 0));
  const { rows } = await pool.query(
    `select p.id, p.name, p.number, p.rarity, p.is_card, p.image_url,
            s.id as set_id, s.name as set_name, g.id as game_id, g.display_name as game_name,
            p.main_sub_type as sub_type, p.main_market as market, p.main_change_pct as change_pct
     from products p
     join sets s on s.id = p.set_id
     join games g on g.id = p.game_id
     ${where.length ? `where ${where.join(" and ")}` : ""}
     order by ${order[sort]}, p.id
     limit ${limit} offset ${offset}`,
    params,
  );
  return rows;
}

/** Opciones de filtro de un juego: rarezas, sets y variantes, con cuántas cartas tiene cada una. */
export async function getFilters(game: number) {
  const [rarities, sets, variants] = await Promise.all([
    pool.query(
      `select rarity as value, count(*)::int as count from products
       where game_id = $1 and rarity is not null group by rarity order by count(*) desc limit 60`,
      [game],
    ),
    pool.query(
      `select s.id, s.name, s.published_on from sets s
       where s.game_id = $1 and exists (select 1 from products p where p.set_id = s.id)
       order by s.published_on desc nulls last, s.name`,
      [game],
    ),
    pool.query(
      `select c.sub_type as value, count(*)::int as count from prices_current c
       join products p on p.id = c.product_id
       where p.game_id = $1 group by c.sub_type order by count(*) desc limit 20`,
      [game],
    ),
  ]);
  return { rarities: rarities.rows, sets: sets.rows, variants: variants.rows };
}

export async function getCard(id: number) {
  const { rows } = await pool.query(
    `select p.id, p.name, p.number, p.rarity, p.is_card, p.image_url, p.tcgplayer_url, p.extended,
            s.id as set_id, s.name as set_name, s.abbreviation as set_code, s.published_on,
            g.id as game_id, g.display_name as game_name
     from products p join sets s on s.id = p.set_id join games g on g.id = p.game_id
     where p.id = $1`,
    [id],
  );
  if (!rows[0]) return null;
  const [prices, history, stats] = await Promise.all([
    pool.query(
      `select sub_type, source, low, mid, high, market, market_prev, change_pct, direct_low, currency, updated_at
       from prices_current where product_id = $1 order by (market is null), market desc`,
      [id],
    ),
    pool.query(
      `select sub_type, source, week, low, mid, market
       from price_history where product_id = $1 and week > now() - interval '1 year' order by week`,
      [id],
    ),
    pool.query(
      `select ret_1w, ret_4w, ret_8w, vol, avg_8w, vs_avg, weeks from card_stats where product_id = $1`,
      [id],
    ),
  ]);
  return { ...rows[0], prices: prices.rows, history: history.rows, stats: stats.rows[0] ?? null };
}

export async function listGames() {
  const { rows } = await pool.query(
    `select g.id, g.display_name as name, count(p.id)::int as products
     from games g left join products p on p.game_id = g.id
     where g.enabled group by g.id
     having count(p.id) > 0
     order by count(p.id) desc, g.display_name`,
  );
  return rows;
}

export async function lastSync() {
  const { rows } = await pool.query(
    `select id, source, started_at, finished_at, status, stats from sync_runs order by id desc limit 1`,
  );
  return rows[0] ?? null;
}
