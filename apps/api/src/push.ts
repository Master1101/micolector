// Notificaciones push del navegador (Web Push): Chrome/Edge/Firefox en Windows, Mac, Linux y Android,
// y la web instalada en iPhone/iPad (iOS 16.4+). Cada dispositivo que acepta avisos guarda una suscripción.
// Las llaves VAPID salen de VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY o, si no están, se crean una vez y se guardan en la BD.
import { generateVAPIDKeys, sendNotification, WebPushError } from "web-push";
import { pool } from "./db.js";
import { AuthError } from "./auth.js";
import { checkAlerts } from "./alerts.js";
import { siteUrl } from "./email.js";
import { cardPath } from "./slug.js";
import { BRAND } from "./brand.js";

interface Vapid { publicKey: string; privateKey: string }
// Se guardan las llaves ya leídas, no la promesa: en Cloudflare Workers una promesa creada en una visita no puede
// terminar en otra ("This promise was created by a request that has since ended").
let vapid: Vapid | null = null;

export async function vapidKeys(): Promise<Vapid> {
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    return { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
  }
  if (vapid) return vapid;
  const fresh = generateVAPIDKeys();
  // Si dos visitas las crean a la vez, gana la primera y las dos usan la misma.
  await pool.query("insert into app_keys (name, value) values ('vapid', $1) on conflict (name) do nothing", [fresh]);
  const { rows } = await pool.query<{ value: Vapid }>("select value from app_keys where name = 'vapid'");
  vapid = rows[0].value;
  return vapid;
}

/** Solo servicios push conocidos: así nadie puede hacer que el servidor mande peticiones a otro lado. */
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, // Chrome, Edge en Android, Opera, Samsung
  /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/, // Firefox
  /^([a-z0-9-]+\.)*notify\.windows\.com$/, // Edge en Windows
  /^web\.push\.apple\.com$/, /^([a-z0-9-]+\.)*push\.apple\.com$/, // Safari (Mac, iPhone)
];

export function validEndpoint(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== "string" || endpoint.length > 1000) return false;
  try {
    const u = new URL(endpoint);
    return u.protocol === "https:" && !u.port && PUSH_HOSTS.some((r) => r.test(u.hostname));
  } catch {
    return false;
  }
}

const b64url = (v: unknown, max: number) => typeof v === "string" && v.length > 0 && v.length <= max && /^[A-Za-z0-9_-]+=*$/.test(v);

export async function subscribe(userId: number, body: Record<string, unknown>, userAgent?: string) {
  const sub = body.subscription as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | undefined;
  if (!sub || !validEndpoint(sub.endpoint) || !b64url(sub.keys?.p256dh, 200) || !b64url(sub.keys?.auth, 100)) {
    throw new AuthError(400, "Suscripción de avisos inválida.");
  }
  const lang = body.lang === "en" ? "en" : "es";
  const currency = typeof body.currency === "string" && /^[A-Z]{3}$/.test(body.currency) ? body.currency : "MXN";
  const { rows: c } = await pool.query("select count(*)::int as n from push_subscriptions where user_id = $1 and endpoint <> $2", [userId, sub.endpoint]);
  if (c[0].n >= 20) {
    // Muchos dispositivos: se va el más viejo.
    await pool.query("delete from push_subscriptions where id = (select id from push_subscriptions where user_id = $1 order by created_at limit 1)", [userId]);
  }
  await pool.query(
    `insert into push_subscriptions (user_id, endpoint, p256dh, auth, lang, currency, user_agent) values ($1, $2, $3, $4, $5, $6, $7)
     on conflict (endpoint) do update set user_id = $1, p256dh = $3, auth = $4, lang = $5, currency = $6, user_agent = $7, fails = 0`,
    [userId, sub.endpoint, sub.keys!.p256dh, sub.keys!.auth, lang, currency, userAgent?.slice(0, 300) ?? null],
  );
  return { ok: true };
}

export async function unsubscribe(endpoint: unknown) {
  if (typeof endpoint !== "string" || endpoint.length > 1000) throw new AuthError(400, "Falta el dispositivo.");
  await pool.query("delete from push_subscriptions where endpoint = $1", [endpoint]);
  return { ok: true };
}

export async function pushDevices(userId: number) {
  const { rows } = await pool.query("select count(*)::int as n from push_subscriptions where user_id = $1", [userId]);
  return { devices: rows[0].n as number };
}

interface Sub { id: number; endpoint: string; p256dh: string; auth: string; lang: string; currency: string }
export interface PushMessage { title: string; body: string; url: string; tag?: string }

/** Para pruebas: lo que se habría mandado. */
export const pushOutbox: { endpoint: string; msg: PushMessage }[] = [];

/** Manda a un dispositivo. Si el servicio dice que ya no existe (404/410) se borra; otros errores se cuentan. */
async function sendTo(sub: Sub, msg: PushMessage): Promise<boolean> {
  if (process.env.NODE_ENV === "test") { pushOutbox.push({ endpoint: sub.endpoint, msg }); return true; }
  const keys = await vapidKeys();
  try {
    await sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      JSON.stringify(msg),
      { vapidDetails: { subject: siteUrl(), publicKey: keys.publicKey, privateKey: keys.privateKey }, TTL: 3 * 24 * 3600, urgency: "normal", timeout: 8000 },
    );
    await pool.query("update push_subscriptions set last_ok_at = now(), fails = 0 where id = $1", [sub.id]);
    return true;
  } catch (e) {
    const status = e instanceof WebPushError ? e.statusCode : 0;
    if (status === 404 || status === 410) await pool.query("delete from push_subscriptions where id = $1", [sub.id]);
    else {
      console.error(`Push falló (${status || (e as Error).message}) en ${new URL(sub.endpoint).hostname}`);
      await pool.query("delete from push_subscriptions where id = $1 and fails >= 9", [sub.id]);
      await pool.query("update push_subscriptions set fails = fails + 1 where id = $1", [sub.id]);
    }
    return false;
  }
}

async function subsOf(userId: number) {
  const { rows } = await pool.query<Sub>("select id::int, endpoint, p256dh, auth, lang, currency from push_subscriptions where user_id = $1", [userId]);
  return rows;
}

/** Aviso de prueba a todos los dispositivos de la persona. */
export async function sendTestPush(userId: number) {
  const subs = await subsOf(userId);
  let sent = 0;
  for (const s of subs) {
    const en = s.lang === "en";
    if (await sendTo(s, {
      title: BRAND,
      body: en ? "Notifications are on. We'll let you know here when one of your price alerts hits." : "Los avisos están prendidos. Aquí te avisamos cuando se cumpla una de tus alertas de precio.",
      url: `${siteUrl()}/alertas`,
      tag: "prueba",
    })) sent++;
  }
  return { sent, devices: subs.length };
}

/** Igual que formatMoney() de la app: símbolo, decimales de la moneda (sin centavos en montos muy grandes) y el código. */
function money(usd: number, currency: string, rate: number | undefined, lang: string) {
  const [cur, v] = rate ? [currency, usd * rate] : ["USD", usd];
  const loc = lang === "en" ? "en-US" : "es-MX";
  try {
    let digits = new Intl.NumberFormat(loc, { style: "currency", currency: cur }).resolvedOptions().maximumFractionDigits ?? 2;
    if (Math.abs(v) >= 100000) digits = 0;
    return new Intl.NumberFormat(loc, { style: "currency", currency: cur, currencyDisplay: "narrowSymbol", minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v) + ` ${cur}`;
  } catch {
    return `${v.toFixed(2)} ${cur}`;
  }
}

/**
 * Avisa por push las alertas cumplidas que no se han visto ni avisado. Un aviso por alerta (agrupa si son más de 3).
 * Las alertas de quien no tiene dispositivos quedan como avisadas para no mandarlas de golpe si luego prende los avisos.
 */
export async function pushTriggeredAlerts(maxUsers = 50) {
  await checkAlerts();
  const { rows } = await pool.query<{
    id: number; user_id: number; direction: string; target: number; triggered_price: number;
    product_id: number; name: string; number: string | null; set_name: string;
  }>(
    `select a.id::int, a.user_id::int, a.direction, a.target::float8 as target, a.triggered_price::float8 as triggered_price,
            p.id as product_id, p.name, p.number, s.name as set_name
     from price_alerts a
     join products p on p.id = a.product_id
     join sets s on s.id = p.set_id
     where a.triggered_at is not null and a.pushed_at is null and not a.seen
     order by a.user_id, a.triggered_at`,
  );
  const { rows: fx } = await pool.query<{ currency: string; rate: number }>("select currency, rate::float8 as rate from fx_rates");
  const rates = new Map(fx.map((r) => [r.currency, r.rate]));
  const byUser = new Map<number, typeof rows>();
  for (const r of rows) byUser.set(r.user_id, [...(byUser.get(r.user_id) ?? []), r]);

  let sent = 0, users = 0;
  for (const [userId, list] of [...byUser].slice(0, maxUsers)) {
    const subs = await subsOf(userId);
    let delivered = subs.length === 0;
    for (const s of subs) {
      const en = s.lang === "en";
      const m = (usd: number) => money(usd, s.currency, rates.get(s.currency), s.lang);
      const msgs: PushMessage[] = list.length > 3
        ? [{
            title: en ? `${list.length} of your price alerts hit` : `Se cumplieron ${list.length} de tus alertas de precio`,
            body: list.slice(0, 3).map((a) => `${a.name}: ${m(a.triggered_price)}`).join(" · ") + "…",
            url: `${siteUrl()}/alertas`,
            tag: "alertas",
          }]
        : list.map((a) => ({
            title: en
              ? `${a.name} ${a.direction === "below" ? "dropped" : "rose"} to ${m(a.triggered_price)}`
              : `${a.name} ${a.direction === "below" ? "bajó" : "subió"} a ${m(a.triggered_price)}`,
            body: `${a.set_name}${a.number ? ` · ${a.number}` : ""} · ${en ? "Your alert" : "Tu alerta"}: ${a.direction === "below" ? (en ? "below" : "menos de") : (en ? "above" : "más de")} ${m(a.target)}`,
            url: `${siteUrl()}${cardPath({ id: a.product_id, name: a.name, set_name: a.set_name })}`,
            tag: `alerta-${a.id}`,
          }));
      for (const msg of msgs) if (await sendTo(s, msg)) { delivered = true; sent++; }
    }
    // Si ningún dispositivo lo recibió (servicio caído) se reintenta en la siguiente vuelta.
    if (delivered) {
      users++;
      await pool.query("update price_alerts set pushed_at = now() where id = any($1::bigint[])", [list.map((a) => a.id)]);
    }
  }
  return { sent, users, pending: rows.length };
}
