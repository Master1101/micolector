// Portafolio de cada usuario: cartas o producto sellado con variante y cantidad; el valor sale de nuestros precios.
import { pool } from "./db.js";
import { AuthError } from "./auth.js";

export const MAX_BATCH = 200;

export async function getPortfolio(userId: number) {
  const { rows } = await pool.query(
    `select pi.id::int, pi.product_id, pi.sub_type, pi.quantity, pi.added_at,
            p.name, p.number, p.rarity, p.is_card, p.image_url,
            s.id as set_id, s.name as set_name, g.display_name as game_name,
            pc.market, pc.market_prev, pc.change_pct
     from portfolio_items pi
     join products p on p.id = pi.product_id
     join sets s on s.id = p.set_id
     join games g on g.id = p.game_id
     left join prices_current pc on pc.product_id = pi.product_id and pc.sub_type = pi.sub_type and pc.source = 'tcgplayer'
     where pi.user_id = $1
     order by pc.market * pi.quantity desc nulls last, pi.added_at desc`,
    [userId],
  );
  let value = 0;
  let prev = 0;
  let cards = 0;
  for (const r of rows) {
    cards += r.quantity;
    if (r.market != null) value += r.market * r.quantity;
    // El cambio compara solo las que tienen precio en ambas semanas.
    if (r.market != null && r.market_prev != null) prev += r.market_prev * r.quantity;
  }
  const comparable = rows.reduce((a, r) => a + (r.market != null && r.market_prev != null ? r.market * r.quantity : 0), 0);
  const change_pct = prev > 0 ? Math.round((comparable / prev - 1) * 10000) / 100 : null;
  return {
    items: rows,
    summary: { value: Math.round(value * 100) / 100, change_pct, items: rows.length, cards },
  };
}

interface AddItem { product_id?: unknown; sub_type?: unknown; quantity?: unknown }

/**
 * Agrega una o varias entradas. Sin variante, usa la principal del producto (la que mostramos en la búsqueda).
 * Si ya estaba, suma la cantidad.
 */
export async function addItems(userId: number, items: unknown) {
  if (!Array.isArray(items) || items.length === 0) throw new AuthError(400, "No hay nada que agregar.");
  if (items.length > MAX_BATCH) throw new AuthError(400, `Máximo ${MAX_BATCH} a la vez.`);
  const clean = (items as AddItem[]).map((it) => {
    const id = Number(it.product_id);
    const qty = it.quantity === undefined ? 1 : Number(it.quantity);
    if (!Number.isInteger(id) || id <= 0) throw new AuthError(400, "Producto inválido.");
    if (!Number.isInteger(qty) || qty < 1 || qty > 9999) throw new AuthError(400, "Cantidad inválida.");
    const sub = typeof it.sub_type === "string" && it.sub_type.trim() ? it.sub_type.trim().slice(0, 60) : null;
    return { id, qty, sub };
  });
  const { rowCount } = await pool.query(
    `insert into portfolio_items (user_id, product_id, sub_type, quantity)
     select $1, p.id, coalesce(x.sub, p.main_sub_type, 'Normal'), x.qty
     from unnest($2::int[], $3::text[], $4::int[]) as x(id, sub, qty)
     join products p on p.id = x.id
     on conflict (user_id, product_id, sub_type)
     do update set quantity = least(portfolio_items.quantity + excluded.quantity, 9999)`,
    [userId, clean.map((c) => c.id), clean.map((c) => c.sub), clean.map((c) => c.qty)],
  );
  return { added: rowCount ?? 0 };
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
