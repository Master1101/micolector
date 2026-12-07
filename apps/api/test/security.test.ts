// Defensas de la API: límites de intentos, CORS, cron y proxy de fotos.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/db.js";
import { migrate } from "../src/migrate.js";
import { buildApp } from "../src/app.js";
import { allowedOrigin } from "../src/security.js";

process.env.NODE_ENV = "test";
process.env.RATE_LIMITS = "1";
const EMAIL = "seguridad-prueba@micolector.test";
let app: Awaited<ReturnType<typeof buildApp>>;

async function cleanup() {
  await pool.query("delete from users where email like 'seguridad-%@micolector.test'");
  await pool.query("delete from rate_limits");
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

test("login: tras 10 contraseñas equivocadas el correo se bloquea 15 minutos, aunque luego acierte", async () => {
  const ip = "10.9.8.7";
  await app.inject({ method: "POST", url: "/auth/register", remoteAddress: ip, payload: { email: EMAIL, password: "contrasena-buena" } });
  for (let i = 0; i < 10; i++) {
    const r = await app.inject({ method: "POST", url: "/auth/login", remoteAddress: ip, payload: { email: EMAIL, password: `mal-${i}` } });
    assert.equal(r.statusCode, 401);
  }
  const locked = await app.inject({ method: "POST", url: "/auth/login", remoteAddress: ip, payload: { email: EMAIL, password: "contrasena-buena" } });
  assert.equal(locked.statusCode, 429);
  // Otro correo desde otra IP sigue funcionando.
  const other = await app.inject({ method: "POST", url: "/auth/login", remoteAddress: "10.1.1.1", payload: { email: "seguridad-otro@micolector.test", password: "x" } });
  assert.equal(other.statusCode, 401);
});

test("registro: máximo 20 cuentas por hora desde la misma IP", async () => {
  const ip = "10.5.5.5";
  let last = 0;
  for (let i = 0; i < 21; i++) {
    last = (await app.inject({ method: "POST", url: "/auth/register", remoteAddress: ip, payload: { email: `seguridad-${i}@micolector.test`, password: "contrasena-buena" } })).statusCode;
  }
  assert.equal(last, 429);
});

test("CORS: solo nuestros orígenes leen respuestas desde otro dominio", async () => {
  assert.equal(allowedOrigin(undefined), true);
  assert.equal(allowedOrigin("https://micolector.ogcmaster11.workers.dev"), true);
  assert.equal(allowedOrigin("https://www.ebay.com"), true);
  assert.equal(allowedOrigin("http://localhost:8081"), true);
  assert.equal(allowedOrigin("https://sitio-malo.com"), false);
  assert.equal(allowedOrigin("https://micolector.ogcmaster11.workers.dev.sitio-malo.com"), false);
  const bad = await app.inject({ method: "GET", url: "/health", headers: { origin: "https://sitio-malo.com" } });
  assert.equal(bad.headers["access-control-allow-origin"], undefined);
  const good = await app.inject({ method: "GET", url: "/health", headers: { origin: "https://www.ebay.com" } });
  assert.equal(good.headers["access-control-allow-origin"], "https://www.ebay.com");
});

test("cron de avisos: con CRON_SECRET solo pasa con la llave correcta", async () => {
  process.env.CRON_SECRET = "llave-del-cron";
  try {
    assert.equal((await app.inject({ method: "GET", url: "/cron/avisos" })).statusCode, 401);
    assert.equal((await app.inject({ method: "GET", url: "/cron/avisos", headers: { authorization: "Bearer otra" } })).statusCode, 401);
    assert.equal((await app.inject({ method: "GET", url: "/cron/avisos", headers: { authorization: "Bearer llave-del-cron" } })).statusCode, 200);
  } finally {
    delete process.env.CRON_SECRET;
  }
});

test("proxy de fotos: solo https y hosts de la lista", async () => {
  for (const u of ["http://www.gundam-gcg.com/a.png", "https://169.254.169.254/latest", "https://evil.com/a.png", "file:///etc/passwd"]) {
    const r = await app.inject({ method: "GET", url: `/img?u=${encodeURIComponent(u)}` });
    assert.equal(r.statusCode, 400, u);
  }
});

test("token de ingesta: tras 20 intentos equivocados por hora, la IP queda fuera", async () => {
  process.env.EBAY_INGEST_TOKEN = "token-de-prueba-largo";
  try {
    const ip = "10.7.7.7";
    for (let i = 0; i < 20; i++) {
      const r = await app.inject({ method: "POST", url: "/pc/sets", remoteAddress: ip, payload: { token: `mal-${i}`, slugs: [] } });
      assert.equal(r.statusCode, 401);
    }
    const r = await app.inject({ method: "POST", url: "/pc/sets", remoteAddress: ip, payload: { token: "token-de-prueba-largo", slugs: [] } });
    assert.equal(r.statusCode, 429);
  } finally {
    delete process.env.EBAY_INGEST_TOKEN;
  }
});
