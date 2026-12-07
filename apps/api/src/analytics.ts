// Analítica propia y anónima (no guarda IP, usuario ni cookies). Dos niveles:
//  - page_views: visitas por día y tipo de página (para siempre, para el resumen semanal).
//  - visits: una fila por vista con huella de un solo día, origen, país y dispositivo (90 días, para el panel de admin).
import { createHash, randomBytes } from "node:crypto";
import { pool } from "./db.js";

const KNOWN = [
  "/", "/buscar", "/explorar", "/portafolio", "/escanear", "/lote", "/planes", "/privacidad", "/terminos", "/cuenta",
  "/ayuda", "/olvide", "/restablecer", "/card/[id]", "/set/[id]", "/precios/[game]",
];

/** "/card/123?x=1" → "/card/[id]". Lo que no sea una página conocida se cuenta como "otra". */
export function normalizeRoute(path: unknown): string {
  if (typeof path !== "string") return "otra";
  const clean = path.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  const route = clean.replace(/^\/(card|set)\/\d+(-[a-z0-9-]*)?$/, "/$1/[id]").replace(/^\/precios\/[a-z0-9-]+$/, "/precios/[game]").replace(/^\/\(tabs\)/, "") || "/";
  return KNOWN.includes(route) ? route : "otra";
}

const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|embedly|whatsapp|telegram|discord|curl|wget|python|node-fetch|axios/i;

/** Celular, tableta o escritorio, solo por el navegador. */
export function deviceOf(ua: string): string {
  if (/ipad|tablet|(android(?!.*mobile))/i.test(ua)) return "tableta";
  if (/mobi|iphone|android/i.test(ua)) return "celular";
  return "escritorio";
}

/** Solo el dominio, sin www ni ruta. Lo que no parezca dominio se descarta. */
export function cleanSource(v: unknown): string | null {
  if (typeof v !== "string" || !v) return null;
  let s = v.trim().toLowerCase().slice(0, 200);
  try { if (/^https?:\/\//.test(s)) s = new URL(s).hostname; } catch { return null; }
  s = s.replace(/^www\./, "").replace(/^(m|l|lm)\.(facebook|instagram)\./, "$2.");
  return /^[a-z0-9][a-z0-9._-]{0,60}$/.test(s) ? s : null;
}

let salt: { day: string; value: string } | null = null;
async function daySalt(): Promise<string> {
  const day = new Date().toISOString().slice(0, 10);
  if (salt?.day === day) return salt.value;
  const { rows } = await pool.query<{ salt: string }>(
    `insert into analytics_salt (day, salt) values ($1, $2) on conflict (day) do update set day = excluded.day returning salt`,
    [day, randomBytes(24).toString("hex")],
  );
  // La sal de días anteriores ya no sirve: se borra para que nadie pueda recalcular huellas viejas.
  await pool.query(`delete from analytics_salt where day < $1`, [day]);
  await pool.query(`delete from visits where ts < now() - interval '90 days'`);
  salt = { day, value: rows[0].salt };
  return salt.value;
}

export type ViewInfo = {
  path?: unknown; ref?: unknown; nuevo?: unknown; cuenta?: unknown; lang?: unknown;
  ip: string; ua: string; country?: string | null;
};

export async function recordView(v: ViewInfo) {
  const route = normalizeRoute(v.path);
  await pool.query(
    `insert into page_views (day, route, views) values (current_date, $1, 1)
     on conflict (day, route) do update set views = page_views.views + 1`,
    [route],
  );
  if (!v.ua || BOT.test(v.ua)) return;
  const visitor = createHash("sha256").update(`${await daySalt()}|${v.ip}|${v.ua}`).digest("hex").slice(0, 16);
  const country = typeof v.country === "string" && /^[A-Z]{2}$/.test(v.country) ? v.country : null;
  const lang = typeof v.lang === "string" ? v.lang.slice(0, 2).toLowerCase().replace(/[^a-z]/g, "") || null : null;
  await pool.query(
    `insert into visits (route, visitor, is_new, source, country, device, lang, logged) values ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [route, visitor, v.nuevo === true, cleanSource(v.ref), country, deviceOf(v.ua), lang, v.cuenta === true],
  );
}

/** Resumen de los últimos N días: visitas por página y cuentas nuevas. */
export async function viewSummary(days = 7) {
  const { rows: routes } = await pool.query(
    `select route, sum(views)::int as views from page_views
     where day > current_date - $1::int group by route order by views desc`,
    [days],
  );
  const { rows: daily } = await pool.query(
    `select to_char(day, 'YYYY-MM-DD') as day, sum(views)::int as views from page_views
     where day > current_date - $1::int group by day order by day`,
    [days],
  );
  const { rows: u } = await pool.query(
    `select count(*)::int as total, count(*) filter (where created_at > now() - make_interval(days => $1::int))::int as new from users`,
    [days],
  );
  return { days, routes, daily, users: u[0] as { total: number; new: number } };
}
