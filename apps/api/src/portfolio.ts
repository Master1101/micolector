// Portafolio de cada usuario: cartas o producto sellado con variante y cantidad; el valor sale de nuestros precios.
import { pool } from "./db.js";
import { AuthError } from "./auth.js";
import { gradeLabel, gradeOf } from "./ebay.js";

export const MAX_BATCH = 200;
export const MAX_PORTFOLIOS = 20;

export interface PortfolioRow { id: number; name: string; items: number; cards: number; value: number }

/** Crea el primer portafolio si el usuario aún no tiene ninguno (cuentas nuevas). */
async function ensureDefault(userId: number) {
  await pool.query(
    `insert into portfolios (user_id, name)
     select $1, 'Mi portafolio' where not exists (select 1 from portfolios where user_id = $1)
     on conflict do nothing`,
    [userId],
  );
}

/** Portafolios del usuario con su valor, en orden de creación. */
export async function listPortfolios(userId: number) {
  await ensureDefault(userId);
  const { rows } = await pool.query<PortfolioRow>(
    `select p.id::int, p.name,
            count(pi.id)::int as items,
            coalesce(sum(pi.quantity), 0)::int as cards,
            round(coalesce(sum(pi.quantity * coalesce(pc.market, pc.low)), 0)::numeric, 2)::float8 as value
     from portfolios p
     left join portfolio_items pi on pi.portfolio_id = p.id
     left join products prod on prod.id = pi.product_id
     left join lateral (
       select x.market, x.low from prices_current x
       where x.product_id = pi.product_id and x.sub_type = pi.sub_type and x.source in ('tcgplayer', 'ebay', 'pricecharting')
       order by case when pi.sub_type = 'Normal' and prod.game_id in (85, 1063, 1068, 1080, 1081, 1086) then 0
                     when pi.sub_type = 'Normal' and x.source = 'tcgplayer' then 0 else 1 end,
                x.updated_at desc, case when x.source = 'ebay' then 0 else 1 end limit 1
     ) pc on true
     where p.user_id = $1
     group by p.id
     order by p.created_at, p.id`,
    [userId],
  );
  return { portfolios: rows };
}

/**
 * Qué portafolio pide el usuario: un id suyo, "all" (todos juntos → null) o nada.
 * Sin nada, al leer se muestran todos y al agregar se usa el primero.
 */
export async function resolvePortfolio(userId: number, raw: unknown, forWrite = false): Promise<number | null> {
  const v = raw == null ? "" : String(raw).trim();
  if (v === "all" || (v === "" && !forWrite)) return null;
  await ensureDefault(userId);
  if (v === "") {
    const { rows } = await pool.query("select id::int from portfolios where user_id = $1 order by created_at, id limit 1", [userId]);
    return rows[0].id;
  }
  const id = Number(v);
  if (!Number.isInteger(id) || id <= 0) throw new AuthError(400, "Portafolio inválido.");
  const { rowCount } = await pool.query("select 1 from portfolios where id = $1 and user_id = $2", [id, userId]);
  if (!rowCount) throw new AuthError(404, "Ese portafolio no existe.");
  return id;
}

function cleanName(raw: unknown) {
  const name = typeof raw === "string" ? raw.trim().replace(/\s+/g, " ") : "";
  if (!name) throw new AuthError(400, "Ponle un nombre al portafolio.");
  if (name.length > 40) throw new AuthError(400, "El nombre puede tener hasta 40 letras.");
  return name;
}

function isDuplicate(e: unknown) {
  return (e as { code?: string }).code === "23505";
}

export async function createPortfolio(userId: number, rawName: unknown) {
  const name = cleanName(rawName);
  await ensureDefault(userId);
  const { rows } = await pool.query("select count(*)::int as n from portfolios where user_id = $1", [userId]);
  if (rows[0].n >= MAX_PORTFOLIOS) throw new AuthError(400, `Puedes tener hasta ${MAX_PORTFOLIOS} portafolios.`);
  try {
    const r = await pool.query("insert into portfolios (user_id, name) values ($1, $2) returning id::int, name", [userId, name]);
    return { ...r.rows[0], items: 0, cards: 0, value: 0 } as PortfolioRow;
  } catch (e) {
    if (isDuplicate(e)) throw new AuthError(409, "Ya tienes un portafolio con ese nombre.");
    throw e;
  }
}

export async function renamePortfolio(userId: number, id: number, rawName: unknown) {
  if (!Number.isInteger(id) || id <= 0) throw new AuthError(404, "Ese portafolio no existe.");
  const name = cleanName(rawName);
  try {
    const { rowCount } = await pool.query("update portfolios set name = $3 where id = $2 and user_id = $1", [userId, id, name]);
    if (!rowCount) throw new AuthError(404, "Ese portafolio no existe.");
  } catch (e) {
    if (isDuplicate(e)) throw new AuthError(409, "Ya tienes un portafolio con ese nombre.");
    throw e;
  }
}

/** Borra un portafolio. Con `moveTo`, sus cartas pasan antes a ese otro portafolio; sin él, se borran con él. */
export async function deletePortfolio(userId: number, id: number, moveTo?: unknown) {
  if (!Number.isInteger(id) || id <= 0) throw new AuthError(404, "Ese portafolio no existe.");
  const client = await pool.connect();
  try {
    await client.query("begin");
    const { rows } = await client.query("select id::int from portfolios where user_id = $1 for update", [userId]);
    if (!rows.some((r) => r.id === id)) throw new AuthError(404, "Ese portafolio no existe.");
    if (rows.length === 1) throw new AuthError(400, "Necesitas al menos un portafolio.");
    if (moveTo != null && moveTo !== "") {
      const target = Number(moveTo);
      if (target === id || !rows.some((r) => r.id === target)) throw new AuthError(400, "Elige otro portafolio para pasar las cartas.");
      await client.query(
        `insert into portfolio_items (user_id, portfolio_id, product_id, sub_type, quantity)
         select user_id, $2, product_id, sub_type, quantity from portfolio_items where portfolio_id = $1
         on conflict (portfolio_id, product_id, sub_type)
         do update set quantity = least(portfolio_items.quantity + excluded.quantity, 9999)`,
        [id, target],
      );
    }
    await client.query("delete from portfolios where id = $1 and user_id = $2", [id, userId]);
    await client.query("commit");
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    client.release();
  }
}

function cleanIds(raw: unknown) {
  if (!Array.isArray(raw) || raw.length === 0) throw new AuthError(400, "No elegiste nada.");
  if (raw.length > 5000) throw new AuthError(400, "Demasiadas a la vez.");
  const ids = raw.map(Number);
  if (ids.some((n) => !Number.isInteger(n) || n <= 0)) throw new AuthError(400, "Selección inválida.");
  return [...new Set(ids)];
}

/** Mueve o copia entradas a otro portafolio del mismo usuario. Si ya estaban allá, suma la cantidad. */
export async function moveItems(userId: number, rawIds: unknown, rawTarget: unknown, copy: boolean) {
  const ids = cleanIds(rawIds);
  const target = await resolvePortfolio(userId, rawTarget, true);
  if (target == null) throw new AuthError(400, "Elige a qué portafolio.");
  const client = await pool.connect();
  try {
    await client.query("begin");
    const { rowCount } = await client.query(
      `insert into portfolio_items (user_id, portfolio_id, product_id, sub_type, quantity)
       select user_id, $3, product_id, sub_type, quantity from portfolio_items
       where user_id = $1 and id = any($2::bigint[]) and portfolio_id <> $3
       on conflict (portfolio_id, product_id, sub_type)
       do update set quantity = least(portfolio_items.quantity + excluded.quantity, 9999)`,
      [userId, ids, target],
    );
    if (!copy) {
      await client.query(
        "delete from portfolio_items where user_id = $1 and id = any($2::bigint[]) and portfolio_id <> $3",
        [userId, ids, target],
      );
    }
    await client.query("commit");
    return { moved: rowCount ?? 0 };
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    client.release();
  }
}

/** Borra varias entradas de una vez (solo las del usuario). */
export async function removeItems(userId: number, rawIds: unknown) {
  const ids = cleanIds(rawIds);
  const { rowCount } = await pool.query("delete from portfolio_items where user_id = $1 and id = any($2::bigint[])", [userId, ids]);
  return { removed: rowCount ?? 0 };
}

/** Cartas de un portafolio, o de todos juntos con `portfolioId` null (cada fila dice de cuál es). */
export async function getPortfolio(userId: number, portfolioId: number | null = null) {
  const { rows } = await pool.query(
    `select pi.id::int, pi.portfolio_id::int, pf.name as portfolio_name, pi.product_id, pi.sub_type, pi.quantity, pi.added_at,
            p.name, p.number, p.rarity, p.is_card, p.image_url,
            s.id as set_id, s.name as set_name, g.display_name as game_name,
            coalesce(pc.market, pc.low) as market, (pc.market is null and pc.low is not null) as listed,
            pc.market_prev, case when pc.market is null then null else pc.change_pct end as change_pct
     from portfolio_items pi
     join portfolios pf on pf.id = pi.portfolio_id
     join products p on p.id = pi.product_id
     join sets s on s.id = p.set_id
     join games g on g.id = p.game_id
     left join lateral (
       select x.market, x.low, x.market_prev, x.change_pct from prices_current x
       where x.product_id = pi.product_id and x.sub_type = pi.sub_type and x.source in ('tcgplayer', 'ebay', 'pricecharting')
       order by case when pi.sub_type = 'Normal' and p.game_id in (85, 1063, 1068, 1080, 1081, 1086) then 0
                     when pi.sub_type = 'Normal' and x.source = 'tcgplayer' then 0 else 1 end,
                x.updated_at desc, case when x.source = 'ebay' then 0 else 1 end limit 1
     ) pc on true
     where pi.user_id = $1 and ($2::bigint is null or pi.portfolio_id = $2)
     order by coalesce(pc.market, pc.low) * pi.quantity desc nulls last, pi.added_at desc, pi.id`,
    [userId, portfolioId],
  );
  let value = 0;
  let prev = 0;
  let cards = 0;
  for (const r of rows) {
    cards += r.quantity;
    if (r.market != null) value += r.market * r.quantity;
    // El cambio compara solo las que tienen precio en ambas semanas.
    // Un precio de listado (sin ventas) no se compara contra ventas anteriores.
    if (r.market != null && r.market_prev != null && !r.listed) prev += r.market_prev * r.quantity;
  }
  const comparable = rows.reduce((a, r) => a + (r.market != null && r.market_prev != null && !r.listed ? r.market * r.quantity : 0), 0);
  const change_pct = prev > 0 ? Math.round((comparable / prev - 1) * 10000) / 100 : null;
  return {
    items: rows,
    summary: { value: Math.round(value * 100) / 100, change_pct, items: rows.length, cards },
  };
}

/** Dónde tiene el usuario esta carta (todas sus variantes y portafolios), para la ficha. */
export async function getCardHoldings(userId: number, productId: number) {
  if (!Number.isInteger(productId) || productId <= 0) throw new AuthError(400, "Producto inválido.");
  const { rows } = await pool.query(
    `select pi.id::int, pi.portfolio_id::int, pf.name as portfolio_name, pi.sub_type, pi.quantity
     from portfolio_items pi join portfolios pf on pf.id = pi.portfolio_id
     where pi.user_id = $1 and pi.product_id = $2
     order by pf.id, pi.sub_type`,
    [userId, productId],
  );
  return { items: rows as { id: number; portfolio_id: number; portfolio_name: string; sub_type: string; quantity: number }[] };
}

interface AddItem { product_id?: unknown; sub_type?: unknown; quantity?: unknown }

/**
 * Agrega una o varias entradas. Sin variante, usa la principal del producto (la que mostramos en la búsqueda).
 * Si ya estaba, suma la cantidad.
 */
export async function addItems(userId: number, items: unknown, rawPortfolio?: unknown) {
  if (!Array.isArray(items) || items.length === 0) throw new AuthError(400, "No hay nada que agregar.");
  if (items.length > MAX_BATCH) throw new AuthError(400, `Máximo ${MAX_BATCH} a la vez.`);
  const clean = (items as AddItem[]).map((it) => {
    const id = Number(it.product_id);
    const qty = it.quantity === undefined ? 1 : Number(it.quantity);
    if (!Number.isInteger(id) || id <= 0) throw new AuthError(400, "Producto inválido.");
    if (!Number.isInteger(qty) || qty < 1 || qty > 9999) throw new AuthError(400, "Cantidad inválida.");
    let sub = typeof it.sub_type === "string" && it.sub_type.trim() ? it.sub_type.trim().slice(0, 60) : null;
    // Certificadas: solo PSA del 1 al 10, guardadas como "PSA 10".
    if (sub && /^psa/i.test(sub)) {
      const g = gradeOf(sub);
      if (!g) throw new AuthError(400, "Grado PSA inválido (1 a 10).");
      sub = gradeLabel(g);
    }
    return { id, qty, sub };
  });
  const portfolioId = await resolvePortfolio(userId, rawPortfolio, true);
  const { rowCount } = await pool.query(
    `insert into portfolio_items (user_id, portfolio_id, product_id, sub_type, quantity)
     select $1, $5, p.id, coalesce(x.sub, p.main_sub_type, 'Normal'), sum(x.qty)
     from unnest($2::int[], $3::text[], $4::int[]) as x(id, sub, qty)
     join products p on p.id = x.id
     group by p.id, coalesce(x.sub, p.main_sub_type, 'Normal')
     on conflict (portfolio_id, product_id, sub_type)
     do update set quantity = least(portfolio_items.quantity + excluded.quantity, 9999)`,
    [userId, clean.map((c) => c.id), clean.map((c) => c.sub), clean.map((c) => c.qty), portfolioId],
  );
  return { added: rowCount ?? 0, portfolio_id: portfolioId };
}

export async function setQuantity(userId: number, itemId: number, quantity: unknown) {
  const qty = Number(quantity);
  if (!Number.isInteger(qty) || qty < 1 || qty > 9999) throw new AuthError(400, "Cantidad inválida.");
  const { rowCount } = await pool.query(
    "update portfolio_items set quantity = $3 where id = $2 and user_id = $1",
    [userId, itemId, qty],
  );
  if (!rowCount) throw new AuthError(404, "No está en tu portafolio.");
}

export async function removeItem(userId: number, itemId: number) {
  const { rowCount } = await pool.query("delete from portfolio_items where id = $2 and user_id = $1", [userId, itemId]);
  if (!rowCount) throw new AuthError(404, "No está en tu portafolio.");
}

/**
 * Valor semanal de lo que el usuario tiene hoy: cantidad × precio de cada semana.
 * El historial tiene huecos, así que cada carta usa su último precio conocido hasta esa semana.
 */
export async function getPortfolioHistory(userId: number, weeks: number, portfolioId: number | null = null) {
  const span = Math.min(Math.max(Math.trunc(weeks) || 26, 2), 104);
  const { rows } = await pool.query(
    `with items as (
       select i.product_id, i.sub_type, sum(i.quantity)::int as quantity, p.game_id from portfolio_items i
       join products p on p.id = i.product_id
       where user_id = $1 and ($3::bigint is null or portfolio_id = $3)
       group by i.product_id, i.sub_type, p.game_id
     ),
     sources as (
       select i.product_id, i.sub_type, pc.source from items i
       join lateral (select x.source from prices_current x
         where x.product_id = i.product_id and x.sub_type = i.sub_type and x.source in ('tcgplayer', 'ebay', 'pricecharting')
         order by case when i.sub_type = 'Normal' and i.game_id not in (85, 1063, 1068, 1080, 1081, 1086) and x.source = 'tcgplayer' then 0 else 1 end,
                  x.updated_at desc, case when x.source = 'ebay' then 0 else 1 end limit 1) pc on true
     ),
     h as (
       select ph.product_id, ph.sub_type, ph.week, ph.market
       from price_history ph
       join sources src on src.product_id = ph.product_id and src.sub_type = ph.sub_type and src.source = ph.source
       where ph.market is not null and ph.week >= current_date - ($2::int * 7)
     ),
     weeks as (select distinct week from h)
     select to_char(w.week, 'YYYY-MM-DD') as week,
            round(sum(i.quantity * lp.market)::numeric, 2)::float8 as value,
            count(*)::int as priced
     from weeks w
     cross join items i
     cross join lateral (
       select h.market from h
       where h.product_id = i.product_id and h.sub_type = i.sub_type and h.week <= w.week
       order by h.week desc limit 1
     ) lp
     group by w.week
     order by w.week`,
    [userId, span, portfolioId],
  );
  return { weeks: span, points: rows as { week: string; value: number; priced: number }[] };
}

/**
 * Avance de colección por set: cuántas cartas distintas del set tienes (cualquier variante), cuántas tiene el set
 * y cuánto valen juntas las que te faltan (precio de su variante principal). Solo sets donde tienes al menos una carta.
 */
export async function getSetProgress(userId: number, setId?: number, portfolioId: number | null = null) {
  const { rows } = await pool.query(
    `with mine as (
       select distinct p.set_id, p.id from portfolio_items pi join products p on p.id = pi.product_id
       where pi.user_id = $1 and ($2::bigint is null or pi.portfolio_id = $2) and p.is_card ${setId ? "and p.set_id = $3" : ""}
     )
     select s.id as set_id, s.name as set_name, g.display_name as game_name,
            count(*) filter (where m.id is not null)::int as owned,
            count(*)::int as total,
            round(coalesce(sum(p.main_market) filter (where m.id is null), 0)::numeric, 2)::float8 as missing_value
     from products p
     join sets s on s.id = p.set_id
     join games g on g.id = s.game_id
     left join mine m on m.id = p.id
     where p.is_card and p.set_id in (select set_id from mine)
     group by s.id, s.name, g.display_name
     order by count(*) filter (where m.id is not null)::float / count(*) desc, s.name`,
    setId ? [userId, portfolioId, setId] : [userId, portfolioId],
  );
  return { sets: rows as { set_id: number; set_name: string; game_name: string; owned: number; total: number; missing_value: number }[] };
}
