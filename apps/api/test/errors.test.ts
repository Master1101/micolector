// Monitoreo de errores propio: agrupa, limpia datos personales y no deja que la web llene la tabla.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/db.js";
import { migrate } from "../src/migrate.js";
import { buildApp } from "../src/app.js";
import { emailErrorDigest, errorSummary, fingerprint, recordError, scrub } from "../src/errors.js";
import { outbox } from "../src/email.js";

process.env.NODE_ENV = "test";
let app: Awaited<ReturnType<typeof buildApp>>;

before(async () => {
  await migrate();
  await pool.query("delete from app_errors where message like 'prueba-err%'");
  app = await buildApp();
  app.get("/__boom", async () => { throw new Error("prueba-err servidor 123"); });
});

after(async () => {
  await pool.query("delete from app_errors where message like 'prueba-err%'");
  await app.close();
  await pool.end();
});

test("scrub quita correos y tokens", () => {
  assert.equal(scrub("falló para ana@x.com con Bearer abc.def"), "falló para <correo> con Bearer <token>");
  assert.equal(scrub("/restablecer?token=zzz&x=1"), "/restablecer?token=<token>&x=1");
});

test("misma huella aunque cambien los números", () => {
  assert.equal(fingerprint("web", "carta 12 no existe", "at a (x.js:1:2)"), fingerprint("web", "carta 99 no existe", "at a (x.js:1:5)"));
  assert.notEqual(fingerprint("web", "a", ""), fingerprint("api", "a", ""));
});

test("un 500 queda guardado y el cliente solo ve un mensaje genérico", async () => {
  const res = await app.inject({ method: "GET", url: "/__boom" });
  assert.equal(res.statusCode, 500);
  assert.deepEqual(res.json(), { error: "Error del servidor" });
  await app.inject({ method: "GET", url: "/__boom" });
  const { rows } = await pool.query("select source, count, route from app_errors where message like 'prueba-err servidor%'");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].source, "api");
  assert.equal(rows[0].count, 2);
  assert.equal(rows[0].route, "GET /__boom");
});

test("POST /events/error guarda errores de la web sin datos personales", async () => {
  const res = await app.inject({
    method: "POST", url: "/events/error",
    payload: { message: "prueba-err web de pepe@correo.mx", stack: "Error\n    at Pantalla (app.js:10:3)", path: "/card/123" },
  });
  assert.equal(res.statusCode, 204);
  const { rows } = await pool.query("select message, route from app_errors where message like 'prueba-err web%'");
  assert.equal(rows[0].message, "prueba-err web de <correo>");
  assert.equal(rows[0].route, "/card/[id]");
  const sum = await errorSummary(7);
  assert.ok(sum.some((e) => e.message.startsWith("prueba-err web") && e.nuevo));
});

test("correo diario de errores solo con ADMIN_EMAIL", async () => {
  delete process.env.ADMIN_EMAIL;
  assert.equal(await emailErrorDigest(), 0);
  process.env.ADMIN_EMAIL = "admin@micolector.test";
  outbox.length = 0;
  assert.ok((await emailErrorDigest()) >= 2);
  assert.equal(outbox.length, 1);
  assert.match(outbox[0].subject, /errores? en las últimas 24 h/);
  delete process.env.ADMIN_EMAIL;
});

test("recordError no truena con datos raros", async () => {
  await recordError("web", { raro: true }, null, 42);
  await recordError("web", "prueba-err " + "x".repeat(5000));
  const { rows } = await pool.query("select length(message) as n from app_errors where message like 'prueba-err xxx%'");
  assert.ok(rows[0].n <= 500);
  await pool.query("delete from app_errors where message = '[object Object]'");
});
