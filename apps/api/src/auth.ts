// Cuentas con correo y contraseña en nuestra propia BD (sin servicios externos).
// Contraseñas con scrypt (node:crypto); sesiones con un token aleatorio que el cliente manda como "Bearer".
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { pool } from "./db.js";
import { emailEnabled, esc, layout, sendEmail, siteUrl } from "./email.js";
import { BRAND } from "./brand.js";

const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, len: number, opts: object) => Promise<Buffer>;
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const SESSION_DAYS = 90;

export interface User { id: number; email: string; name: string | null; plan: string }

export class AuthError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, 32, SCRYPT);
  return `scrypt$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string) {
  const [alg, salt, key] = stored.split("$");
  if (alg !== "scrypt" || !salt || !key) return false;
  const expected = Buffer.from(key, "base64");
  const got = await scryptAsync(password, Buffer.from(salt, "base64"), expected.length, SCRYPT);
  return timingSafeEqual(expected, got);
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export function normalizeEmail(email: unknown) {
  if (typeof email !== "string") return null;
  const e = email.trim().toLowerCase();
  return e.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
}

function checkPassword(password: unknown): string {
  if (typeof password !== "string" || password.length < 8) throw new AuthError(400, "La contraseña debe tener al menos 8 caracteres.");
  if (password.length > 200) throw new AuthError(400, "La contraseña es demasiado larga.");
  return password;
}

async function newSession(userId: number) {
  const token = randomBytes(32).toString("base64url");
  await pool.query(
    `insert into sessions (token_hash, user_id, expires_at) values ($1, $2, now() + interval '${SESSION_DAYS} days')`,
    [sha256(token), userId],
  );
  return token;
}

export async function register(body: { email?: unknown; password?: unknown; name?: unknown }) {
  const email = normalizeEmail(body.email);
  if (!email) throw new AuthError(400, "Escribe un correo válido.");
  const password = checkPassword(body.password);
  const name = typeof body.name === "string" && body.name.trim() ? body.name.trim().slice(0, 80) : null;
  const hash = await hashPassword(password);
  const { rows } = await pool.query<User>(
    `insert into users (email, name, password_hash) values ($1, $2, $3)
     on conflict do nothing returning id::int, email, name, plan`,
    [email, name, hash],
  );
  if (!rows[0]) throw new AuthError(409, "Ya existe una cuenta con ese correo. Inicia sesión.");
  return { token: await newSession(rows[0].id), user: rows[0] };
}

// Se guarda el texto ya listo, no la promesa: en Cloudflare Workers una promesa creada en una visita no puede
// terminar en otra ("This promise was created by a request that has since ended").
let dummy: string | null = null;
const dummyHash = async () => (dummy ??= await hashPassword(randomBytes(16).toString("hex")));

export async function login(body: { email?: unknown; password?: unknown }) {
  const email = normalizeEmail(body.email);
  const password = typeof body.password === "string" ? body.password : "";
  const { rows } = await pool.query<User & { password_hash: string }>(
    `select id::int, email, name, plan, password_hash from users where lower(email) = $1`,
    [email ?? ""],
  );
  const u = rows[0];
  // Mismo mensaje y mismo tiempo si no existe el correo o la contraseña no coincide (no revela quién tiene cuenta).
  if (!u) await verifyPassword(password, await dummyHash());
  if (!u || !(await verifyPassword(password, u.password_hash))) throw new AuthError(401, "Correo o contraseña incorrectos.");
  return { token: await newSession(u.id), user: { id: u.id, email: u.email, name: u.name, plan: u.plan } };
}

/** Usuario del encabezado Authorization: Bearer <token>, o null si no hay sesión válida. */
export async function userFromHeader(header: string | undefined): Promise<User | null> {
  const token = header?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token) return null;
  const { rows } = await pool.query<User>(
    `select u.id::int, u.email, u.name, u.plan from sessions s join users u on u.id = s.user_id
     where s.token_hash = $1 and s.expires_at > now()`,
    [sha256(token)],
  );
  return rows[0] ?? null;
}

export async function logout(header: string | undefined) {
  const token = header?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (token) await pool.query("delete from sessions where token_hash = $1", [sha256(token)]);
}

const sessionHash = (header: string | undefined) => {
  const token = header?.match(/^Bearer\s+(\S+)$/i)?.[1];
  return token ? sha256(token) : "";
};

async function checkCurrentPassword(userId: number, password: unknown) {
  const { rows } = await pool.query<{ password_hash: string }>("select password_hash from users where id = $1", [userId]);
  if (!rows[0] || typeof password !== "string" || !(await verifyPassword(password, rows[0].password_hash))) {
    throw new AuthError(403, "La contraseña actual no es correcta.");
  }
}

/** Cambia el nombre visible (vacío = sin nombre). */
export async function updateProfile(userId: number, body: { name?: unknown }) {
  if (body.name !== null && typeof body.name !== "string") throw new AuthError(400, "Nombre inválido.");
  const name = typeof body.name === "string" && body.name.trim() ? body.name.trim().slice(0, 80) : null;
  const { rows } = await pool.query<User>(
    "update users set name = $2 where id = $1 returning id::int, email, name, plan",
    [userId, name],
  );
  return { user: rows[0] };
}

/** Cambia la contraseña pidiendo la actual y cierra las demás sesiones (otros dispositivos). */
export async function changePassword(userId: number, body: { current?: unknown; next?: unknown }, header: string | undefined) {
  await checkCurrentPassword(userId, body.current);
  const next = checkPassword(body.next);
  await pool.query("update users set password_hash = $2 where id = $1", [userId, await hashPassword(next)]);
  const { rowCount } = await pool.query("delete from sessions where user_id = $1 and token_hash <> $2", [userId, sessionHash(header)]);
  return { ok: true, closed_sessions: rowCount ?? 0 };
}

/** Cierra la sesión en todos los demás dispositivos. */
export async function logoutOthers(userId: number, header: string | undefined) {
  const { rowCount } = await pool.query("delete from sessions where user_id = $1 and token_hash <> $2", [userId, sessionHash(header)]);
  return { ok: true, closed_sessions: rowCount ?? 0 };
}

/**
 * Borra la cuenta y todo lo suyo (portafolios, cartas, alertas y sesiones caen en cascada).
 * Derecho de cancelación (ARCO): pide la contraseña para confirmar.
 */
export async function deleteAccount(userId: number, body: { password?: unknown }) {
  await checkCurrentPassword(userId, body.password);
  const client = await pool.connect();
  try {
    await client.query("begin");
    // Copia de seguridad de la migración 012: también se borra lo de este usuario.
    const { rows } = await client.query("select to_regclass('portfolio_items_respaldo_012') is not null as has");
    if (rows[0].has) await client.query("delete from portfolio_items_respaldo_012 where user_id = $1", [userId]);
    await client.query("delete from users where id = $1", [userId]);
    await client.query("commit");
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    client.release();
  }
  return { ok: true };
}

const RESET_HOURS = 24;

/** Crea un link para restablecer la contraseña (24 h, un solo uso). null si no hay cuenta con ese correo. */
export async function createResetToken(email: unknown): Promise<string | null> {
  const e = normalizeEmail(email);
  if (!e) return null;
  const { rows } = await pool.query<{ id: number }>("select id::int from users where lower(email) = $1", [e]);
  if (!rows[0]) return null;
  const token = randomBytes(32).toString("base64url");
  await pool.query(
    `insert into password_resets (token_hash, user_id, expires_at) values ($1, $2, now() + interval '${RESET_HOURS} hours')`,
    [sha256(token), rows[0].id],
  );
  return token;
}

const RESET_PER_HOUR = 3; // por cuenta
const RESET_GLOBAL_PER_HOUR = 60; // en total, para no gastar la cuota diaria de Resend si alguien abusa

/** "Olvidé mi contraseña": manda el link al correo. Responde igual exista o no la cuenta (no revela quién tiene cuenta). */
export async function requestPasswordReset(body: { email?: unknown }) {
  if (!emailEnabled() && process.env.NODE_ENV !== "test") {
    throw new AuthError(503, "Por ahora no podemos mandar correos. Escríbenos desde Ayuda con el correo de tu cuenta.");
  }
  const e = normalizeEmail(body.email);
  if (!e) throw new AuthError(400, "Escribe un correo válido.");
  const { rows } = await pool.query<{ id: number; name: string | null; mine: number; total: number }>(
    `select u.id::int, u.name,
       (select count(*)::int from password_resets r where r.user_id = u.id and r.created_at > now() - interval '1 hour') as mine,
       (select count(*)::int from password_resets r where r.created_at > now() - interval '1 hour') as total
     from users u where lower(u.email) = $1`,
    [e],
  );
  const u = rows[0];
  if (!u || u.mine >= RESET_PER_HOUR || u.total >= RESET_GLOBAL_PER_HOUR) return { ok: true };
  const token = await createResetToken(e);
  if (!token) return { ok: true };
  const link = `${siteUrl()}/restablecer?token=${token}`;
  const hola = u.name ? `Hola ${esc(u.name)},` : "Hola,";
  const sent = await sendEmail({
    to: e,
    subject: `Cambia tu contraseña de ${BRAND}`,
    html: layout("Cambia tu contraseña", [
      hola,
      "Pediste cambiar la contraseña de tu cuenta. Usa el botón para elegir una nueva. El link sirve una sola vez y vence en 24 horas.",
      "Si no fuiste tú, ignora este correo: tu contraseña sigue igual.",
    ], { label: "Elegir nueva contraseña", url: link }),
    text: `${u.name ? `Hola ${u.name},` : "Hola,"}\n\nPediste cambiar la contraseña de tu cuenta de ${BRAND}. Abre este link para elegir una nueva (sirve una vez y vence en 24 horas):\n\n${link}\n\nSi no fuiste tú, ignora este correo.`,
  });
  if (!sent) throw new AuthError(502, "No pudimos mandar el correo. Intenta en unos minutos o escríbenos desde Ayuda.");
  return { ok: true };
}

/** Cambia la contraseña con el token del link, cierra todas las sesiones y abre una nueva. */
export async function resetPassword(body: { token?: unknown; password?: unknown }) {
  const password = checkPassword(body.password);
  const token = typeof body.token === "string" ? body.token : "";
  const hash = await hashPassword(password);
  const client = await pool.connect();
  let userId: number;
  try {
    await client.query("begin");
    const { rows } = await client.query<{ user_id: number }>(
      `update password_resets set used_at = now()
       where token_hash = $1 and used_at is null and expires_at > now() returning user_id::int`,
      [sha256(token)],
    );
    if (!rows[0]) throw new AuthError(400, "El link ya se usó o venció. Pide uno nuevo con \"¿Olvidaste tu contraseña?\".");
    userId = rows[0].user_id;
    await client.query("update users set password_hash = $2 where id = $1", [userId, hash]);
    await client.query("delete from sessions where user_id = $1", [userId]);
    await client.query("commit");
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    client.release();
  }
  const { rows } = await pool.query<User>("select id::int, email, name, plan from users where id = $1", [userId]);
  return { token: await newSession(userId), user: rows[0] };
}
