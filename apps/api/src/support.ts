// Ayuda y contacto sin servicio de correo: los mensajes se guardan en la BD y salen en el resumen semanal.
import { AuthError, normalizeEmail, type User } from "./auth.js";
import { pool } from "./db.js";

export const SUPPORT_TOPICS = ["duda", "error", "precio", "cuenta", "privacidad", "idea", "otro"] as const;
const PER_HOUR = 3; // por correo, para frenar spam

export async function createSupportMessage(
  body: { email?: unknown; topic?: unknown; message?: unknown; website?: unknown },
  user: User | null,
) {
  // Campo trampa: las personas no lo ven; si llega lleno es un bot. Se responde igual para no darle pistas.
  if (typeof body.website === "string" && body.website.trim()) return { ok: true };
  const email = user?.email ?? normalizeEmail(body.email);
  if (!email) throw new AuthError(400, "Escribe un correo válido para poder responderte.");
  const topic = SUPPORT_TOPICS.includes(body.topic as (typeof SUPPORT_TOPICS)[number]) ? (body.topic as string) : "otro";
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (message.length < 10) throw new AuthError(400, "Cuéntanos un poco más (al menos 10 letras).");
  if (message.length > 4000) throw new AuthError(400, "El mensaje es muy largo (máximo 4,000 letras).");
  const { rows } = await pool.query(
    "select count(*)::int as n from support_messages where email = $1 and created_at > now() - interval '1 hour'",
    [email],
  );
  if (rows[0].n >= PER_HOUR) throw new AuthError(429, "Ya recibimos varios mensajes tuyos. Intenta de nuevo en una hora.");
  await pool.query(
    "insert into support_messages (user_id, email, topic, message) values ($1, $2, $3, $4)",
    [user?.id ?? null, email, topic, message],
  );
  return { ok: true };
}

/** Mensajes sin responder (para el resumen semanal). */
export async function pendingSupport(limit = 50) {
  const { rows } = await pool.query(
    `select id::int, to_char(created_at at time zone 'America/Mexico_City', 'YYYY-MM-DD HH24:MI') as created, email, topic, message
     from support_messages where status = 'nuevo' order by created_at limit $1`,
    [limit],
  );
  return rows as { id: number; created: string; email: string; topic: string; message: string }[];
}
