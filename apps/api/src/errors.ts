// Monitoreo de errores propio: guarda errores del servidor (500) y de la web, agrupados por huella.
// No guarda IP, usuario ni datos personales; borra correos y tokens del texto por si vinieran.
import { createHash } from "node:crypto";
import { pool } from "./db.js";
import { normalizeRoute } from "./analytics.js";
import { BRAND } from "./brand.js";

const clip = (v: unknown, n: number) => (typeof v === "string" ? v : v == null ? "" : String(v)).slice(0, n);

/** Quita correos, tokens largos y números de sesión del texto. */
export function scrub(s: string): string {
  return s
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "<correo>")
    .replace(/Bearer\s+\S+/gi, "Bearer <token>")
    .replace(/\b[a-f0-9]{32,}\b/gi, "<token>")
    .replace(/([?&](token|key|t)=)[^&\s]+/gi, "$1<token>");
}

/** Mismo error = mismo origen, mismo mensaje (sin números) y misma primera línea del stack. */
export function fingerprint(source: string, message: string, detail: string): string {
  const frame = detail.split("\n").find((l) => /at |@/.test(l)) ?? "";
  const norm = (s: string) => s.replace(/\d+/g, "N").replace(/\?[^\s)]*/g, "");
  return createHash("sha1").update(`${source}|${norm(message)}|${norm(frame)}`).digest("hex").slice(0, 16);
}

export async function recordError(source: "api" | "web", message: unknown, detail?: unknown, route?: unknown) {
  const msg = scrub(clip(message, 500)) || "(sin mensaje)";
  const det = scrub(clip(detail, 2000).split("\n").slice(0, 8).join("\n"));
  const r = source === "web" ? normalizeRoute(route) : scrub(clip(route, 200).split("?")[0]);
  await pool.query(
    `insert into app_errors (source, fingerprint, message, detail, route) values ($1, $2, $3, $4, $5)
     on conflict (source, fingerprint) do update set count = app_errors.count + 1, last_seen = now(), route = excluded.route`,
    [source, fingerprint(source, msg, det), msg, det || null, r || null],
  );
}

/** Errores vistos en los últimos N días, los más repetidos primero. También borra los de hace más de 90 días. */
export async function errorSummary(days = 7) {
  await pool.query("delete from app_errors where last_seen < now() - interval '90 days'");
  const { rows } = await pool.query<{ id: number; source: string; message: string; route: string | null; count: number; first_seen: string; last_seen: string; nuevo: boolean }>(
    `select id, source, message, route, count, to_char(first_seen, 'YYYY-MM-DD') as first_seen,
            to_char(last_seen, 'YYYY-MM-DD HH24:MI') as last_seen, first_seen > now() - make_interval(days => $1::int) as nuevo
     from app_errors where last_seen > now() - make_interval(days => $1::int) order by count desc, last_seen desc limit 30`,
    [days],
  );
  return rows;
}

/**
 * Correo diario a ADMIN_EMAIL (si está puesto y Resend está prendido) con los errores de las últimas 24 h.
 * Lo llama el cron diario de avisos. Si no hubo errores, no manda nada.
 */
export async function emailErrorDigest(): Promise<number> {
  const to = process.env.ADMIN_EMAIL;
  if (!to) return 0;
  const { rows } = await pool.query<{ source: string; message: string; route: string | null; count: number; nuevo: boolean }>(
    `select source, message, route, count, first_seen > now() - interval '1 day' as nuevo
     from app_errors where last_seen > now() - interval '1 day' order by (source = 'api') desc, count desc limit 20`,
  );
  if (!rows.length) return 0;
  const { sendEmail, layout, esc } = await import("./email.js");
  const lines = rows.map((r) => `${r.source === "api" ? "Servidor" : "Web"}${r.nuevo ? " (nuevo)" : ""} · ${r.count}× · ${r.route ?? ""} · ${r.message}`);
  await sendEmail({
    to,
    subject: `${BRAND}: ${rows.length} error${rows.length === 1 ? "" : "es"} en las últimas 24 h`,
    text: lines.join("\n"),
    html: layout("Errores de las últimas 24 horas", [
      "Lista de errores que vio el sitio. Pásasela a Claude para que los arregle.",
      ...lines.map((l) => esc(l)),
    ]),
  });
  return rows.length;
}
