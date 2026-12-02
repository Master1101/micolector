// Pruebas de Explorar: índice encadenado (función pura) y forma de la respuesta de /explore y /fx.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/db.js";
import { migrate } from "../src/migrate.js";
import { buildApp } from "../src/app.js";
import { chainIndex } from "../src/sync/explore-stats.js";

process.env.NODE_ENV = "test";
let app: Awaited<ReturnType<typeof buildApp>>;

before(async () => {
  await migrate();
  app = await buildApp();
});

after(async () => {
  await app.close();
  await pool.end();
});

test("índice encadenado parte de 100 y acumula cambios semana a semana", () => {
  const out = chainIndex([
    { week: "2026-11-16", cur: 220, prv: 200, n: 3 }, // +10%
    { week: "2026-11-09", cur: 200, prv: 100, n: 2 }, // +100% (llega desordenado)
    { week: "2026-11-23", cur: 110, prv: 220, n: 3 }, // −50%
  ]);
  assert.deepEqual(out.map((p) => p.week), ["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23"]);
  assert.deepEqual(out.map((p) => p.value), [100, 200, 220, 110]);
});

test("índice ignora semanas sin precio previo", () => {
  const out = chainIndex([
    { week: "2026-11-09", cur: 50, prv: 0, n: 1 },
    { week: "2026-11-16", cur: 60, prv: 50, n: 1 },
  ]);
  assert.deepEqual(out.map((p) => p.value), [100, 100, 120]);
});

test("/explore trae índice, mercados y listas", async () => {
  const res = await app.inject({ url: "/explore" });
  assert.equal(res.statusCode, 200);
  assert.match(String(res.headers["cache-control"]), /s-maxage/);
  const body = res.json();
  assert.equal(body.game, 0);
  assert.ok(Array.isArray(body.index.series));
  for (const k of ["markets", "gainers", "losers", "momentum", "dips", "blue_chips", "volatile", "valuable", "hot_sets", "new_sets"]) {
    assert.ok(Array.isArray(body[k]), k);
  }
  for (const c of body.gainers) assert.ok(c.market >= 5 && c.ret_1w > 0);
  for (const c of body.losers) assert.ok(c.ret_1w < 0);
});

test("/explore con juego inexistente responde vacío", async () => {
  const res = await app.inject({ url: "/explore?game=999999" });
  assert.equal(res.statusCode, 200);
  assert.equal(res.json().gainers.length, 0);
});

test("/fx responde un mapa de tipos de cambio", async () => {
  const res = await app.inject({ url: "/fx" });
  assert.equal(res.statusCode, 200);
  assert.equal(typeof res.json().rates, "object");
});
