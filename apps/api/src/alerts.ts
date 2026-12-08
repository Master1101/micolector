// Alertas de precio por usuario. Se revisan contra el precio actual cada vez que se leen
// (los precios cambian una vez por semana con la sincronización), y la primera vez que se cumplen queda la fecha.
import { pool } from "./db.js";
import { AuthError } from "./auth.js";
import { esc, layout, sendEmail, siteUrl } from "./email.js";

export const ALERT_LIMITS: Record<string, number> = { free: 1, pro: 10 };

/** Marca como cumplidas las que ya cruzaron el objetivo con el precio actual (de un usuario o de todos). */
export async function checkAlerts(userId?: number) {
  await pool.query(
    `update price_alerts a set triggered_at = now(), triggered_price = pc.market, seen = false
     from (select distinct on (product_id, sub_type) product_id, sub_type, market
           from prices_current where source in ('tcgplayer', 'ebay', 'pricecharting') and market is not null
           order by product_id, sub_type,
                    updated_at desc,
                    case when source = 'ebay' then 0 else 1 end) pc
     where ($1::bigint is null or a.user_id = $1) and a.triggered_at is null
       and pc.product_id = a.product_id and pc.sub_type = a.sub_type
       and ((a.direction = 'below' and pc.market <= a.target) or (a.direction = 'above' and pc.market >= a.target))`,
    [userId ?? null],
  );
}

export async function listAlerts(userId: number) {
  await checkAlerts(userId);
  const { rows } = await pool.query(
    `select a.id::int, a.product_id, a.sub_type, a.direction, a.target::float8 as target, a.created_at,
            a.triggered_at, a.triggered_price::float8 as triggered_price, a.seen,
            p.name, p.number, p.image_url, s.name as set_name, g.display_name as game_name, pc.market::float8 as market
     from price_alerts a
     join products p on p.id = a.product_id
     join sets s on s.id = p.set_id
     join games g on g.id = p.game_id
     left join lateral (
       select x.market from prices_current x
       where x.product_id = a.product_id and x.sub_type = a.sub_type and x.source in ('tcgplayer', 'ebay', 'pricecharting')
       order by x.updated_at desc, case when x.source = 'ebay' then 0 else 1 end limit 1
     ) pc on true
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

const mxn = (usd: number, rate: number) => `$${Math.round(usd * rate).toLocaleString("es-MX")} MXN`;

/**
 * Manda por correo las alertas cumplidas que la persona aún no vio ni se le avisaron (un correo por persona).
 * Como mucho maxUsers personas por vuelta (la función de Vercel tiene 10 s); las demás salen en la siguiente.
 */
export async function emailTriggeredAlerts(maxUsers = 20) {
  await checkAlerts();
  const { rows } = await pool.query<{
    id: number; user_id: number; email: string; uname: string | null; direction: string; target: number;
    triggered_price: number; product_id: number; name: string; number: string | null; set_name: string;
  }>(
    `select a.id::int, a.user_id::int, u.email, u.name as uname, a.direction, a.target::float8 as target,
            a.triggered_price::float8 as triggered_price, p.id as product_id, p.name, p.number, s.name as set_name
     from price_alerts a
     join users u on u.id = a.user_id
     join products p on p.id = a.product_id
     join sets s on s.id = p.set_id
     where a.triggered_at is not null and a.emailed_at is null and not a.seen
     order by a.user_id, a.triggered_at`,
  );
  const fx = await pool.query<{ rate: number }>("select rate::float8 as rate from fx_rates where currency = 'MXN'");
  const rate = fx.rows[0]?.rate ?? 0;
  const money = (usd: number) => (rate ? mxn(usd, rate) : `US$${usd.toFixed(2)}`);
  const byUser = new Map<number, typeof rows>();
  for (const r of rows) byUser.set(r.user_id, [...(byUser.get(r.user_id) ?? []), r]);

  let sent = 0;
  for (const list of [...byUser.values()].slice(0, maxUsers)) {
    const u = list[0];
    const line = (a: (typeof rows)[number]) =>
      `${a.name}${a.number ? ` (${a.number})` : ""}, ${a.set_name}: ${a.direction === "below" ? "bajó" : "subió"} a ${money(a.triggered_price)} (tu alerta: ${a.direction === "below" ? "menos de" : "más de"} ${money(a.target)})`;
    const subject = list.length === 1
      ? `${list[0].name} ${list[0].direction === "below" ? "bajó" : "subió"} de precio`
      : `${list.length} de tus alertas de precio se cumplieron`;
    const ok = await sendEmail({
      to: u.email,
      subject,
      html: layout(list.length === 1 ? "Se cumplió tu alerta de precio" : "Se cumplieron tus alertas de precio", [
        u.uname ? `Hola ${esc(u.uname)},` : "Hola,",
        ...list.map((a) => `<a href="${siteUrl()}/card/${a.product_id}" style="color:#7c5cff">${esc(line(a))}</a>`),
        "Los precios se actualizan una vez por semana. Puedes borrar tus alertas en Portafolio.",
      ], { label: "Ver mis alertas", url: `${siteUrl()}/portafolio` }),
      text: `${u.uname ? `Hola ${u.uname},` : "Hola,"}\n\n${list.map((a) => `- ${line(a)}\n  ${siteUrl()}/card/${a.product_id}`).join("\n")}\n\nVer mis alertas: ${siteUrl()}/portafolio`,
    });
    if (!ok) continue;
    sent++;
    await pool.query("update price_alerts set emailed_at = now() where id = any($1::bigint[])", [list.map((a) => a.id)]);
  }
  return { sent, pending: rows.length };
}
