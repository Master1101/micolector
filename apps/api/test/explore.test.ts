// Pruebas de Explorar: índice encadenado (función pura) y forma de la respuesta de /explore y /fx.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/db.js";
import { migrate } from "../src/migrate.js";
import { buildApp } from "../src/app.js";
import { chainIndex } from "../src/sync/explore-stats.js";
import { changeOf, lastWeeks } from "../src/explore.js";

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

test("lastWeeks corta por fecha y changeOf mide el cambio del periodo", () => {
  const s = ["2026-10-05", "2026-10-12", "2026-10-19", "2026-11-02", "2026-11-09"].map((week, i) => ({ week, value: 100 + i * 10 }));
  assert.deepEqual(lastWeeks(s, 1).map((p) => p.week), ["2026-11-02", "2026-11-09"]);
  // 4 semanas atrás = 12 oct (falta el 26 oct: no se "inventa" una semana por posición).
  assert.deepEqual(lastWeeks(s, 4).map((p) => p.week), ["2026-10-12", "2026-10-19", "2026-11-02", "2026-11-09"]);
  assert.equal(changeOf(lastWeeks(s, 1)), 7.69);
  assert.equal(changeOf([{ week: "2026-11-09", value: 100 }]), null);
  assert.equal(lastWeeks([], 4).length, 0);
});

test("/explore anuncia los periodos y cuáles son de paga", async () => {
  const body = (await app.inject({ url: "/explore" })).json();
  assert.deepEqual(body.periods.map((p: { key: string }) => p.key), ["week", "month", "6m", "12m"]);
  assert.deepEqual(body.periods.filter((p: { pro: boolean }) => p.pro).map((p: { key: string }) => p.key), ["6m", "12m"]);
  assert.equal(typeof body.history_weeks, "number");
});

test("/explore/history: mes libre, 6 y 12 meses solo plan Coleccionista", async () => {
  assert.equal((await app.inject({ url: "/explore/history?period=x" })).statusCode, 400);
  const month = await app.inject({ url: "/explore/history?period=month" });
  assert.equal(month.statusCode, 200);
  assert.equal(month.headers["cache-control"], "no-store");
  assert.ok(Array.isArray(month.json().index.series));

  const locked = await app.inject({ url: "/explore/history?period=6m" });
  assert.equal(locked.statusCode, 403);
  assert.equal(locked.json().locked, true);

  const email = `periodos-${Date.now()}@prueba.mx`;
  const reg = (await app.inject({ method: "POST", url: "/auth/register", payload: { email, password: "contrasena-larga" } })).json();
  assert.equal(reg.user.plan, "free");
  const auth = { authorization: `Bearer ${reg.token}` };
  assert.equal((await app.inject({ url: "/explore/history?period=12m", headers: auth })).statusCode, 403);
  await pool.query("update users set plan = 'pro' where id = $1", [reg.user.id]);
  const pro = await app.inject({ url: "/explore/history?period=12m", headers: auth });
  assert.equal(pro.statusCode, 200);
  assert.equal(pro.json().weeks, 52);

  process.env.PRO_ABIERTO = "1";
  try {
    assert.equal((await app.inject({ url: "/explore/history?period=6m" })).statusCode, 200);
  } finally {
    delete process.env.PRO_ABIERTO;
  }
  await pool.query("delete from users where id = $1", [reg.user.id]);
});

test("/geo devuelve el país del visitante solo si viene un código válido", async () => {
  const res = await app.inject({ url: "/geo", headers: { "x-vercel-ip-country": "MX" } });
  assert.equal(res.json().country, "MX");
  assert.match(String(res.headers["cache-control"]), /no-store/);
  const bad = await app.inject({ url: "/geo", headers: { "x-vercel-ip-country": "<x>" } });
  assert.equal(bad.json().country, null);
});
