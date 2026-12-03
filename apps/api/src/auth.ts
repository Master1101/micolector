// Cuentas con correo y contraseña en nuestra propia BD (sin servicios externos).
// Contraseñas con scrypt (node:crypto); sesiones con un token aleatorio que el cliente manda como "Bearer".
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { pool } from "./db.js";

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

export async function login(body: { email?: unknown; password?: unknown }) {
  const email = normalizeEmail(body.email);
  const password = typeof body.password === "string" ? body.password : "";
  const { rows } = await pool.query<User & { password_hash: string }>(
    `select id::int, email, name, plan, password_hash from users where lower(email) = $1`,
    [email ?? ""],
  );
  const u = rows[0];
  // Mismo mensaje si no existe el correo o la contraseña no coincide.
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
