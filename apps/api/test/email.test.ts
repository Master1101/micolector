// Correos (Resend): "olvidé mi contraseña" y avisos de alertas cumplidas. En pruebas los correos van a `outbox`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/db.js";
import { migrate } from "../src/migrate.js";
import { buildApp } from "../src/app.js";
import { outbox } from "../src/email.js";
import { emailTriggeredAlerts } from "../src/alerts.js";

process.env.NODE_ENV = "test";
const GAME = 990710, SET = 990711, CARD = 990712;
let app: Awaited<ReturnType<typeof buildApp>>;

async function cleanup() {
  await pool.query("delete from users where email like '%@correo-prueba.test'");
  await pool.query("delete from products where id = $1", [CARD]);
  await pool.query("delete from sets where id = $1", [SET]);
  await pool.query("delete from games where id = $1", [GAME]);
}

before(async () => {
  await migrate();
  await cleanup();
  await pool.query("insert into games (id, name, display_name) values ($1, 'T', 'T')", [GAME]);
  await pool.query("insert into sets (id, game_id, name) values ($1, $2, 'Set <Prueba>')", [SET, GAME]);
  await pool.query("insert into products (id, game_id, set_id, name, number) values ($1, $2, $3, 'Pikachu', '025')", [CARD, GAME, SET]);
  await pool.query("insert into prices_current (product_id, sub_type, source, market) values ($1, 'Normal', 'tcgplayer', 5)", [CARD]);
  app = await buildApp();
});

after(async () => {
  await cleanup();
  await app.close();
  await pool.end();
});

const register = async (email: string, name?: string) =>
  (await app.inject({ method: "POST", url: "/auth/register", payload: { email, password: "contrasena-prueba", name } })).json();

test("olvidé mi contraseña: manda el link, no revela cuentas y frena abusos", async () => {
  const email = "olvido@correo-prueba.test";
  await register(email, "Ana <b>");
  outbox.length = 0;

  const r = await app.inject({ method: "POST", url: "/auth/forgot", payload: { email: email.toUpperCase() } });
  assert.equal(r.statusCode, 200);
  assert.equal(outbox.length, 1);
  assert.equal(outbox[0].to, email);
  assert.ok(!outbox[0].html.includes("<b>"), "el nombre va escapado");
  const token = outbox[0].text.match(/restablecer\?token=([\w-]+)/)?.[1];
  assert.ok(token);
  const ok = await app.inject({ method: "POST", url: "/auth/reset", payload: { token, password: "contrasena-nueva" } });
  assert.equal(ok.statusCode, 200);

  // Sin cuenta: misma respuesta y ningún correo.
  const none = await app.inject({ method: "POST", url: "/auth/forgot", payload: { email: "nadie@correo-prueba.test" } });
  assert.equal(none.statusCode, 200);
  assert.equal(outbox.length, 1);
  assert.equal((await app.inject({ method: "POST", url: "/auth/forgot", payload: { email: "no-es-correo" } })).statusCode, 400);

  // Máximo 3 por hora por cuenta.
  for (let i = 0; i < 4; i++) await app.inject({ method: "POST", url: "/auth/forgot", payload: { email } });
  assert.equal(outbox.length, 3);
});

test("alertas cumplidas: un correo por persona, una sola vez, y nada si ya las vio en la app", async () => {
  const a = await register("alerta-a@correo-prueba.test");
  const b = await register("alerta-b@correo-prueba.test");
  for (const u of [a, b]) {
    const r = await app.inject({
      method: "POST", url: "/alerts", headers: { authorization: `Bearer ${u.token}` },
      payload: { product_id: CARD, direction: "below", target: 10 },
    });
    assert.equal(r.statusCode, 201);
  }
  // b abre su portafolio: la ve cumplida en la app y la marca como vista.
  await app.inject({ method: "GET", url: "/alerts", headers: { authorization: `Bearer ${b.token}` } });
  await app.inject({ method: "POST", url: "/alerts/seen", headers: { authorization: `Bearer ${b.token}` } });

  outbox.length = 0;
  await emailTriggeredAlerts();
  const mine = outbox.filter((m) => m.to.endsWith("@correo-prueba.test"));
  assert.deepEqual(mine.map((m) => m.to), ["alerta-a@correo-prueba.test"]);
  assert.match(mine[0].subject, /Pikachu bajó/);
  assert.ok(mine[0].html.includes("Set &lt;Prueba&gt;"));

  outbox.length = 0;
  await emailTriggeredAlerts();
  assert.equal(outbox.filter((m) => m.to.endsWith("@correo-prueba.test")).length, 0);
});
