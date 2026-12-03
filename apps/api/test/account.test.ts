// Mi cuenta (nombre, contraseña, borrar) y el formulario de Ayuda, contra Postgres real.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/db.js";
import { migrate } from "../src/migrate.js";
import { buildApp } from "../src/app.js";
import { pendingSupport } from "../src/support.js";
import { createResetToken } from "../src/auth.js";

process.env.NODE_ENV = "test";
const EMAIL = "cuenta-prueba@micolector.test";
let app: Awaited<ReturnType<typeof buildApp>>;

async function cleanup() {
  await pool.query("delete from support_messages where email like '%@micolector.test'");
  await pool.query("delete from users where email like '%@micolector.test'");
}

before(async () => {
  await migrate();
  await cleanup();
  app = await buildApp();
});

after(async () => {
  await cleanup();
  await app.close();
  await pool.end();
});

const auth = (token: string) => ({ authorization: `Bearer ${token}` });

test("cambiar nombre, contraseña, cerrar otras sesiones y borrar la cuenta", async () => {
  const reg = (await app.inject({ method: "POST", url: "/auth/register", payload: { email: EMAIL, password: "contrasena-vieja" } })).json();
  const other = (await app.inject({ method: "POST", url: "/auth/login", payload: { email: EMAIL, password: "contrasena-vieja" } })).json();

  const named = await app.inject({ method: "PATCH", url: "/me", headers: auth(reg.token), payload: { name: "  Ogar  " } });
  assert.equal(named.json().user.name, "Ogar");

  const wrong = await app.inject({ method: "POST", url: "/me/password", headers: auth(reg.token), payload: { current: "mal", next: "contrasena-nueva" } });
  assert.equal(wrong.statusCode, 403);
  const short = await app.inject({ method: "POST", url: "/me/password", headers: auth(reg.token), payload: { current: "contrasena-vieja", next: "corta" } });
  assert.equal(short.statusCode, 400);
  const ok = await app.inject({ method: "POST", url: "/me/password", headers: auth(reg.token), payload: { current: "contrasena-vieja", next: "contrasena-nueva" } });
  assert.equal(ok.statusCode, 200);
  assert.equal(ok.json().closed_sessions, 1);
  // La sesión actual sigue; la del otro dispositivo se cerró.
  assert.equal((await app.inject({ method: "GET", url: "/me", headers: auth(reg.token) })).statusCode, 200);
  assert.equal((await app.inject({ method: "GET", url: "/me", headers: auth(other.token) })).statusCode, 401);
  assert.equal((await app.inject({ method: "POST", url: "/auth/login", payload: { email: EMAIL, password: "contrasena-vieja" } })).statusCode, 401);

  await app.inject({ method: "POST", url: "/portfolios", headers: auth(reg.token), payload: { name: "Prueba" } });
  const noDel = await app.inject({ method: "POST", url: "/me/delete", headers: auth(reg.token), payload: { password: "contrasena-vieja" } });
  assert.equal(noDel.statusCode, 403);
  const del = await app.inject({ method: "POST", url: "/me/delete", headers: auth(reg.token), payload: { password: "contrasena-nueva" } });
  assert.equal(del.statusCode, 200);
  assert.equal((await app.inject({ method: "GET", url: "/me", headers: auth(reg.token) })).statusCode, 401);
  const { rows } = await pool.query("select count(*)::int as n from users where email = $1", [EMAIL]);
  assert.equal(rows[0].n, 0);
});

test("Ayuda: guarda el mensaje, valida, frena spam e ignora bots", async () => {
  const email = "ayuda@micolector.test";
  const bad = await app.inject({ method: "POST", url: "/support", payload: { email: "no-es-correo", message: "Hola, una duda larga" } });
  assert.equal(bad.statusCode, 400);
  const tiny = await app.inject({ method: "POST", url: "/support", payload: { email, message: "hola" } });
  assert.equal(tiny.statusCode, 400);
  const bot = await app.inject({ method: "POST", url: "/support", payload: { email, message: "compra seguidores baratos", website: "x" } });
  assert.equal(bot.statusCode, 201);
  for (let i = 0; i < 3; i++) {
    const r = await app.inject({ method: "POST", url: "/support", payload: { email, topic: "precio", message: `El precio de mi carta no cuadra ${i}` } });
    assert.equal(r.statusCode, 201);
  }
  const spam = await app.inject({ method: "POST", url: "/support", payload: { email, message: "Otra vez el mismo mensaje" } });
  assert.equal(spam.statusCode, 429);
  const mine = (await pendingSupport()).filter((m) => m.email === email);
  assert.equal(mine.length, 3);
  assert.equal(mine[0].topic, "precio");
});

test("restablecer contraseña con link de un solo uso", async () => {
  const email = "olvido@micolector.test";
  const reg = (await app.inject({ method: "POST", url: "/auth/register", payload: { email, password: "contrasena-olvidada" } })).json();
  assert.equal(await createResetToken("nadie@micolector.test"), null);
  const token = await createResetToken(email.toUpperCase());
  assert.ok(token);
  const short = await app.inject({ method: "POST", url: "/auth/reset", payload: { token, password: "corta" } });
  assert.equal(short.statusCode, 400);
  const ok = await app.inject({ method: "POST", url: "/auth/reset", payload: { token, password: "contrasena-recuperada" } });
  assert.equal(ok.statusCode, 200);
  assert.equal(ok.json().user.email, email);
  // La sesión vieja se cierra, la nueva sirve y el link no se puede reusar.
  assert.equal((await app.inject({ method: "GET", url: "/me", headers: auth(reg.token) })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/me", headers: auth(ok.json().token) })).statusCode, 200);
  const again = await app.inject({ method: "POST", url: "/auth/reset", payload: { token, password: "otra-contrasena" } });
  assert.equal(again.statusCode, 400);
  const bad = await app.inject({ method: "POST", url: "/auth/reset", payload: { token: "inventado", password: "otra-contrasena" } });
  assert.equal(bad.statusCode, 400);
  assert.equal((await app.inject({ method: "POST", url: "/auth/login", payload: { email, password: "contrasena-recuperada" } })).statusCode, 200);
});
