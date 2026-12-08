import { pcUrlOf } from "./pricecharting.js";
import { byPopularity } from "./game-rank.js";
import { pool } from "./db.js";
import { FAN_COLS, FAN_JOIN, withBanner } from "./set-banner.js";

export const SORTS = ["relevance", "price_desc", "price_asc", "change_desc", "change_asc", "name", "newest", "number"] as const;
export type Sort = (typeof SORTS)[number];

export interface SearchParams {
  q?: string;
  game?: number;
  set?: number;
  rarity?: string;
  variant?: string;
  cardsOnly?: boolean;
  sealedOnly?: boolean;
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

/**
 * Precio "de mercado" creíble para listas de subidas/bajadas. TCGplayer calcula el market con ventas
 * recientes; en cartas que casi no se venden, una sola venta cara lo deja arriba de TODOS los
 * listados actuales (market > alto) o muy lejos del precio medio. Esos saltos no son tendencia.
 * `p` es el alias de products.
 */
export const STEADY_PRICE = `not exists (
  select 1 from prices_current pc
  where pc.product_id = p.id and pc.sub_type = p.main_sub_type and pc.source = 'tcgplayer'
    and ((pc.high is not null and pc.market > pc.high * 1.05) or (pc.mid is not null and pc.market > pc.mid * 2)))`;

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
  else if (p.sealedOnly) where.push("not p.is_card");
  if (p.minPrice !== undefined) where.push(`p.main_market >= ${add(p.minPrice)}`);
  if (p.maxPrice !== undefined) where.push(`p.main_market <= ${add(p.maxPrice)}`);
  if (sort === "change_desc" || sort === "change_asc") {
    where.push("p.main_change_pct is not null");
    where.push(STEADY_PRICE);
    // Como en Explorar: la semana pasada también debía valer US$5+, así no salen saltos de centavos a dólares.
    if (p.minPrice === undefined) {
      where.push(`p.main_market >= ${CHANGE_MIN_PRICE}`);
      where.push(`p.main_market / nullif(1 + p.main_change_pct / 100, 0) >= ${CHANGE_MIN_PRICE}`);
    }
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
    // Número de carta dentro del set: "2" antes que "10" (por largo y luego texto).
    number: "length(p.number) asc nulls last, p.number asc",
  };

  const limit = add(Math.min(Math.max(p.limit ?? 30, 1), 100));
  const offset = add(Math.max(p.offset ?? 0, 0));
  const { rows } = await pool.query(
    `select p.id, p.name, p.number, p.rarity, p.is_card, p.image_url,
            s.id as set_id, s.name as set_name, g.id as game_id, g.display_name as game_name,
            p.main_sub_type as sub_type, p.main_market as market, p.main_change_pct as change_pct, p.main_listed as listed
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

/**
 * Opciones de filtro de un juego: rarezas, sets y variantes, con cuántas cartas tiene cada una.
 * Con `set`, las rarezas y variantes se limitan a ese set (para la página del set).
 */
export async function getFilters(game: number, set?: number) {
  const bySet = set ? "and p.set_id = $2" : "";
  const args = set ? [game, set] : [game];
  const [rarities, sets, variants] = await Promise.all([
    pool.query(
      `select p.rarity as value, count(*)::int as count from products p
       where p.game_id = $1 ${bySet} and p.rarity is not null group by p.rarity order by count(*) desc limit 60`,
      args,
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
       where p.game_id = $1 ${bySet} and c.sub_type !~ '^PSA ' group by c.sub_type order by count(*) desc limit 20`,
      args,
    ),
  ]);
  return { rarities: rarities.rows, sets: sets.rows, variants: variants.rows };
}

/** Ficha de un set: datos, valor total (suma del precio principal de sus cartas) y cambio semanal. */
export async function getSet(id: number) {
  const { rows } = await pool.query(
    `select s.id, s.name, s.abbreviation as code, s.published_on, g.id as game_id, g.display_name as game_name,
            (select count(*)::int from products p where p.set_id = s.id) as products,
            (select count(*)::int from products p where p.set_id = s.id and p.is_card) as cards,
            ss.value, ss.change_pct, ${FAN_COLS}
     from sets s join games g on g.id = s.game_id
     left join set_stats ss on ss.set_id = s.id
     ${FAN_JOIN}
     where s.id = $1`,
    [id],
  );
  return rows[0] ? withBanner(rows)[0] : null;
}

/** Sets cuyo nombre o código coincide con el texto (sin acentos); los más nuevos primero entre iguales. */
export async function searchSets(q: string, game?: number, limit = 6) {
  const terms = searchTerms(q);
  if (!terms.length) return [];
  const params: unknown[] = [];
  const add = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };
  const doc = "lower(f_unaccent(s.name || ' ' || coalesce(s.abbreviation, '')))";
  const where = terms.map((t) => `${doc} like lower(f_unaccent(${add(`%${t}%`)}))`);
  if (game) where.push(`s.game_id = ${add(game)}`);
  const qp = add(terms.join(" "));
  const { rows } = await pool.query(
    `select s.id, s.name, s.abbreviation as code, s.published_on, g.display_name as game_name,
            (select count(*)::int from products p where p.set_id = s.id) as products, s.cover_url
     from sets s join games g on g.id = s.game_id and g.enabled
     where ${where.join(" and ")} and exists (select 1 from products p where p.set_id = s.id)
     order by word_similarity(lower(f_unaccent(${qp})), ${doc}) desc, s.published_on desc nulls last
     limit ${add(limit)}`,
    params,
  );
  return withBanner(rows);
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
  const [prices, history, stats, versions, pcUrl] = await Promise.all([
    pool.query(
      `select sub_type, source, low, mid, high, market, market_prev, change_pct, direct_low, currency, updated_at
       from prices_current pc where product_id = $1
       order by case when exists (select 1 from price_decisions d where d.product_id = pc.product_id
                                  and d.sub_type = pc.sub_type and d.winner_source = pc.source) then 0 else 1 end,
                (market is null), market desc`,
      [id],
    ),
    pool.query(
      `select sub_type, source, week, market
       from price_history where product_id = $1 and week > now() - interval '1 year' order by week`,
      [id],
    ),
    pool.query(
      `select ret_1w, ret_4w, ret_8w, vol, avg_8w, vs_avg, weeks from card_stats where product_id = $1`,
      [id],
    ),
    otherVersions(rows[0].game_id, rows[0].number),
    pcUrlOf(id),
  ]);
  return { ...rows[0], prices: prices.rows, history: history.rows, stats: stats.rows[0] ?? null, other_versions: versions, pc_url: pcUrl };
}

/** Juego en inglés (TCGplayer) <-> su versión japonesa de la lista oficial (id + 1000): misma numeración de cartas. */
const LANG_PAIRS: Record<number, { game: number; lang: "jp" | "en" }> = Object.fromEntries(
  [68, 63, 80, 81, 86].flatMap((en) => [[en, { game: 1000 + en, lang: "jp" }], [1000 + en, { game: en, lang: "en" }]]),
);

/** Las versiones de la misma carta (mismo número) en el otro idioma, con su foto y set. */
async function otherVersions(gameId: number, number: string | null) {
  const pair = LANG_PAIRS[gameId];
  if (!pair || !number) return null;
  const { rows } = await pool.query(
    `select p.id, p.name, p.image_url, s.name as set_name, m.market, coalesce(m.listed, false) as listed
     from products p join sets s on s.id = p.set_id
     left join lateral (select coalesce(pc.market, pc.low) as market, pc.market is null as listed
                        from prices_current pc where pc.product_id = p.id and coalesce(pc.market, pc.low) is not null
                        order by (pc.market is null), coalesce(pc.market, pc.low) desc limit 1) m on true
     where p.game_id = $1 and p.is_card
       and regexp_replace(split_part(upper(trim(p.number)), ' ', 1), '^[A-Z0-9]+/', '') = regexp_replace(split_part(upper(trim($2)), ' ', 1), '^[A-Z0-9]+/', '')
     order by p.set_id, p.id limit 12`,
    [pair.game, number],
  );
  return { lang: pair.lang, game_id: pair.game, cards: rows };
}

/** Nombres de producto sellado que a veces llegan con rareza o número (cajas, cases, displays). */
const SEALED_NAME = "(booster|box case|\\mcase\\M|display|bundle|starter deck|\\mtin\\M|gift box|collection box)";

/**
 * Juegos con productos. Para la vista de juegos en Buscar trae cuántos sets tiene y hasta 8 imágenes
 * de cartas sueltas (nunca sellado): primero las más caras de sets del último año, luego las más caras
 * de cualquier set y, en juegos sin precio (One Piece Japón), las alternas más nuevas. La app enseña
 * las 3 primeras que sí cargan, porque TCGplayer a veces aún no tiene foto de cartas nuevas.
 */
export async function listGames() {
  const { rows } = await pool.query(
    `select g.id, g.display_name as name, c.products, c.sets,
            coalesce(
              (select array_agg(x.image_url) from (
                 select p.image_url from products p left join sets s on s.id = p.set_id
                 where p.game_id = g.id and p.is_card and p.image_url is not null
                   and (p.number is not null or p.rarity is not null)
                   and p.name !~* $1
                 order by (s.published_on between current_date - 365 and current_date) is true desc,
                          p.main_market desc nulls last,
                          p.name like '%(Alternate Art%' desc, p.id desc
                 limit 8) x),
              '{}') as images
     from games g
     join lateral (
       select count(*)::int as products, count(distinct p.set_id)::int as sets from products p where p.game_id = g.id
     ) c on c.products > 0
     where g.enabled
     order by c.products desc, g.display_name`,
    [SEALED_NAME],
  );
  return byPopularity(rows);
}

/**
 * Todos los sets de un juego, del más nuevo al más viejo, con su imagen de TCGplayer: la caja o sobre
 * del set si existe; si no, el producto sellado más caro; si no hay sellado, su carta más cara.
 */
export async function listGameSets(game: number) {
  const { rows } = await pool.query(
    `select s.id, s.name, s.abbreviation as code, s.published_on, c.products, c.cards,
            ss.value, ss.change_pct, img.image_url, ${FAN_COLS}
     from sets s
     join lateral (
       select count(*)::int as products, count(*) filter (where p.is_card)::int as cards from products p where p.set_id = s.id
     ) c on c.products > 0
     left join set_stats ss on ss.set_id = s.id
     left join lateral (
       select p.image_url from products p
       where p.set_id = s.id and p.image_url is not null
       order by p.is_card,
                case when p.is_card then 0
                     when p.name ~* 'booster (box|display)' and p.name !~* 'case' then 0
                     when p.name ~* 'booster pack' then 1 else 2 end,
                p.main_market desc nulls last
       limit 1
     ) img on true
     ${FAN_JOIN}
     where s.game_id = $1
     order by s.published_on desc nulls last, s.name`,
    [game],
  );
  return withBanner(rows);
}

export async function lastSync() {
  const { rows } = await pool.query(
    `select id, source, started_at, finished_at, status, stats from sync_runs where source = 'tcgcsv' order by id desc limit 1`,
  );
  return rows[0] ?? null;
}
