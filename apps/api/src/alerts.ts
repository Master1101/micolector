// Alertas de precio por usuario. Se revisan contra el precio actual cada vez que se leen
// (los precios cambian una vez por semana con la sincronización), y la primera vez que se cumplen queda la fecha.
import { pool } from "./db.js";
import { AuthError } from "./auth.js";

export const ALERT_LIMITS: Record<string, number> = { free: 1, pro: 10 };

export async function listAlerts(userId: number) {
  // Marca como cumplidas las que ya cruzaron el objetivo con el precio actual.
  await pool.query(
    `update price_alerts a set triggered_at = now(), triggered_price = pc.market, seen = false
     from prices_current pc
     where a.user_id = $1 and a.triggered_at is null
       and pc.product_id = a.product_id and pc.sub_type = a.sub_type and pc.source in ('tcgplayer', 'ebay') and pc.market is not null
       and ((a.direction = 'below' and pc.market <= a.target) or (a.direction = 'above' and pc.market >= a.target))`,
    [userId],
  );
  const { rows } = await pool.query(
    `select a.id::int, a.product_id, a.sub_type, a.direction, a.target::float8 as target, a.created_at,
            a.triggered_at, a.triggered_price::float8 as triggered_price, a.seen,
            p.name, p.number, p.image_url, s.name as set_name, g.display_name as game_name, pc.market::float8 as market
     from price_alerts a
     join products p on p.id = a.product_id
     join sets s on s.id = p.set_id
     join games g on g.id = p.game_id
     left join prices_current pc on pc.product_id = a.product_id and pc.sub_type = a.sub_type and pc.source in ('tcgplayer', 'ebay')
     where a.user_id = $1
     order by a.triggered_at desc nulls last, a.created_at desc`,
    [userId],
  );
  const { rows: u } = await pool.query("select plan from users where id = $1", [userId]);
  const plan = u[0]?.plan ?? "free";
  return { alerts: rows, plan, limit: ALERT_LIMITS[plan] ?? 1, unseen: rows.filter((r) => r.triggered_at && !r.seen).length };
}

export async function createAlert(userId: number, body: { product_id?: unknown; sub_type?: unknown; direction?: unknown; target?: unknown }) {
  const productId = Number(body.product_id);
  const target = Number(body.target);
  const direction = body.direction;
  if (!Number.isInteger(productId) || productId <= 0) throw new AuthError(400, "Producto inválido.");
  if (direction !== "below" && direction !== "above") throw new AuthError(400, "Elige si avisar cuando baje o cuando suba.");
  if (!Number.isFinite(target) || target <= 0 || target > 10_000_000) throw new AuthError(400, "Escribe un precio objetivo válido.");
  const sub = typeof body.sub_type === "string" && body.sub_type.trim() ? body.sub_type.trim().slice(0, 60) : null;

  const client = await pool.connect();
  try {
    await client.query("begin");
    // Bloquea al usuario para que dos clics rápidos no se salten el límite.
    const { rows: u } = await client.query("select plan from users where id = $1 for update", [userId]);
    const limit = ALERT_LIMITS[u[0]?.plan ?? "free"] ?? 1;
    const { rows: c } = await client.query("select count(*)::int as n from price_alerts where user_id = $1", [userId]);
    if (c[0].n >= limit) {
      throw new AuthError(403, limit === 1
        ? "El plan gratis incluye 1 alerta. Borra la que tienes o espera el plan Coleccionista (10 alertas)."
        : `Tu plan incluye ${limit} alertas. Borra alguna para crear otra.`);
    }
    const { rows } = await client.query(
      `insert into price_alerts (user_id, product_id, sub_type, direction, target)
       select $1, p.id, coalesce($3, p.main_sub_type, 'Normal'), $4, round($5::numeric, 4) from products p where p.id = $2
       returning id::int`,
      [userId, productId, sub, direction, target],
    );
    if (!rows[0]) throw new AuthError(404, "No encontramos ese producto.");
    await client.query("commit");
    return { id: rows[0].id };
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    client.release();
  }
}

export async function deleteAlert(userId: number, id: number) {
  const { rowCount } = await pool.query("delete from price_alerts where id = $2 and user_id = $1", [userId, id]);
  if (!rowCount) throw new AuthError(404, "No existe esa alerta.");
}

export async function markAlertsSeen(userId: number) {
  await pool.query("update price_alerts set seen = true where user_id = $1 and triggered_at is not null", [userId]);
}
