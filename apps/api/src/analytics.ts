// Analítica propia y anónima: solo cuenta visitas por día y tipo de página (no guarda IP, usuario ni cookies).
import { pool } from "./db.js";

const KNOWN = ["/", "/buscar", "/portafolio", "/escanear", "/lote", "/planes", "/privacidad", "/terminos", "/cuenta", "/ayuda", "/restablecer", "/card/[id]", "/set/[id]"];

/** "/card/123?x=1" → "/card/[id]". Lo que no sea una página conocida se cuenta como "otra". */
export function normalizeRoute(path: unknown): string {
  if (typeof path !== "string") return "otra";
  const clean = path.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  const route = clean.replace(/^\/(card|set)\/\d+$/, "/$1/[id]").replace(/^\/\(tabs\)/, "") || "/";
  return KNOWN.includes(route) ? route : "otra";
}

export async function recordView(path: unknown) {
  await pool.query(
    `insert into page_views (day, route, views) values (current_date, $1, 1)
     on conflict (day, route) do update set views = page_views.views + 1`,
    [normalizeRoute(path)],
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
