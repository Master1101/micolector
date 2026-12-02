import { pool } from "./db.ts";

export interface SearchParams { q: string; game?: number; cardsOnly?: boolean; limit?: number; offset?: number }

// Precio "principal" para listar: la variante con precio de mercado, prefiriendo Normal.
const MAIN_PRICE = `
  left join lateral (
    select c.sub_type, c.market, c.low, c.updated_at from prices_current c
    where c.product_id = p.id and c.source = 'tcgplayer'
    order by (c.market is null), (c.sub_type = 'Normal') desc, c.market desc
    limit 1
  ) mp on true`;

/** Separa la búsqueda en términos; cada término debe aparecer en el nombre o número. */
export function searchTerms(q: string): string[] {
  return q
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/[%_\\]/g, ""))
    .filter(Boolean)
    .slice(0, 8);
}

export async function searchProducts({ q, game, cardsOnly = false, limit = 30, offset = 0 }: SearchParams) {
  const terms = searchTerms(q);
  if (!terms.length) return [];

  const params: unknown[] = [terms.join(" ")];
  const where: string[] = [];
  for (const t of terms) {
    params.push(`%${t}%`);
    where.push(`p.search_text like lower(f_unaccent($${params.length}))`);
  }
  if (game) { params.push(game); where.push(`p.game_id = $${params.length}`); }
  if (cardsOnly) where.push("p.is_card");
  params.push(Math.min(Math.max(limit, 1), 100), Math.max(offset, 0));

  const { rows } = await pool.query(
    `select p.id, p.name, p.number, p.rarity, p.is_card, p.image_url,
            s.id as set_id, s.name as set_name, g.id as game_id, g.display_name as game_name,
            mp.sub_type, mp.market, mp.low
     from products p
     join sets s on s.id = p.set_id
     join games g on g.id = p.game_id
     ${MAIN_PRICE}
     where ${where.join(" and ")}
     order by (p.search_text like lower(f_unaccent($1)) || '%') desc,
              word_similarity(lower(f_unaccent($1)), p.search_text) desc,
              p.is_card desc, mp.market desc nulls last, p.id
     limit $${params.length - 1} offset $${params.length}`,
    params,
  );
  return rows;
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
  const [prices, history] = await Promise.all([
    pool.query(
      `select sub_type, source, low, mid, high, market, direct_low, currency, updated_at
       from prices_current where product_id = $1 order by (market is null), market desc`,
      [id],
    ),
    pool.query(
      `select sub_type, source, week, low, mid, market
       from price_history where product_id = $1 and week > now() - interval '1 year' order by week`,
      [id],
    ),
  ]);
  return { ...rows[0], prices: prices.rows, history: history.rows };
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
