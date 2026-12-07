// Cloudflare Workers: rutas que pasan por la API, Fastify de bolsillo (mini-fastify.ts) y historial compacto.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/db.js";
import { migrate } from "../src/migrate.js";
import { routeOf } from "../src/worker.js";
import Fastify from "../src/mini-fastify.js";
import cors from "../src/mini-cors.js";
import { compactHistory } from "../src/sync/history.js";

process.env.NODE_ENV = "test";

before(async () => {
  await migrate();
});
after(async () => {
  await pool.end();
});

test("worker: qué direcciones van a la API y cuáles son archivos de la web", () => {
  assert.equal(routeOf("/api/search"), "/search");
  assert.equal(routeOf("/api"), "/");
  assert.equal(routeOf("/card/123-charizard-ex"), "/seo/card/123-charizard-ex");
  assert.equal(routeOf("/set/45/"), "/seo/set/45");
  assert.equal(routeOf("/precios/pokemon"), "/seo/precios/pokemon");
  assert.equal(routeOf("/sitemap.xml"), "/sitemap.xml");
  assert.equal(routeOf("/sitemap-cartas-2.xml"), "/sitemap-cartas-2.xml");
  assert.equal(routeOf("/"), null);
  assert.equal(routeOf("/buscar"), null);
  assert.equal(routeOf("/_expo/static/js/web/index.js"), null);
  assert.equal(routeOf("/card/abc"), null);
});

test("mini-fastify: rutas fijas antes que :params, JSON, errores, HEAD, 404 y onSend", async () => {
  const app = Fastify();
  app.get("/items/:id", async (req: { params: { id: string } }) => ({ id: req.params.id }));
  app.get("/items/nuevos", async () => ({ nuevos: true }));
  app.get("/sitemap-:part", async (req: { params: { part: string } }) => req.params.part);
  app.post("/eco", async (req: { body: unknown; query: unknown }) => ({ body: req.body, query: req.query }));
  app.get("/falla", async () => {
    throw Object.assign(new Error("mal"), { statusCode: 400 });
  });
  app.get("/truena", async () => {
    throw new Error("oops");
  });
  app.get("/redir", async (_req: unknown, reply: { redirect: (u: string, c: number) => unknown }) => reply.redirect("/a", 301));
  app.addHook("onSend", async (_req: unknown, reply: { header: (k: string, v: string) => void }, payload: unknown) => {
    reply.header("x-hook", "1");
    return payload;
  });
  app.setErrorHandler(async (err: unknown, _req: unknown, reply: { code: (n: number) => { send: (b: unknown) => unknown } }) => {
    const status = (err as { statusCode?: number }).statusCode;
    return reply.code(status && status < 500 ? status : 500).send({ error: (err as Error).message });
  });

  let r = await app.inject({ url: "/items/nuevos" });
  assert.deepEqual(r.json(), { nuevos: true });
  r = await app.inject({ url: "/items/a%20b" });
  assert.deepEqual(r.json(), { id: "a b" });
  assert.match(String(r.headers["content-type"]), /application\/json/);
  assert.equal(r.headers["x-hook"], "1");
  r = await app.inject({ url: "/sitemap-cartas-1.xml" });
  assert.equal(r.body, "cartas-1.xml");
  r = await app.inject({ method: "POST", url: "/eco?a=1&a=2&b=x", headers: { "content-type": "application/json" }, payload: '{"x":1}' });
  assert.deepEqual(r.json(), { body: { x: 1 }, query: { a: ["1", "2"], b: "x" } });
  r = await app.inject({ method: "POST", url: "/eco", payload: { y: 2 } });
  assert.deepEqual((r.json() as { body: unknown }).body, { y: 2 });
  r = await app.inject({ method: "POST", url: "/eco", headers: { "content-type": "application/json" }, payload: "{mal" });
  assert.equal(r.statusCode, 400);
  r = await app.inject({ url: "/falla" });
  assert.equal(r.statusCode, 400);
  assert.deepEqual(r.json(), { error: "mal" });
  r = await app.inject({ url: "/truena" });
  assert.equal(r.statusCode, 500);
  r = await app.inject({ method: "HEAD", url: "/items/nuevos" });
  assert.equal(r.statusCode, 200);
  assert.equal(r.body, "");
  r = await app.inject({ url: "/no-existe" });
  assert.equal(r.statusCode, 404);
  r = await app.inject({ url: "/redir" });
  assert.equal(r.statusCode, 301);
  assert.equal(r.headers.location, "/a");
});

test("mini-fastify: CORS solo para orígenes permitidos y preflight", async () => {
  const app = Fastify();
  await app.register(cors as never, { origin: (o: string | undefined, cb: (e: null, ok: boolean) => void) => cb(null, o === "https://bien.com") });
  app.get("/x", async () => ({ ok: true }));
  let r = await app.inject({ url: "/x", headers: { origin: "https://bien.com" } });
  assert.equal(r.headers["access-control-allow-origin"], "https://bien.com");
  r = await app.inject({ url: "/x", headers: { origin: "https://mal.com" } });
  assert.equal(r.headers["access-control-allow-origin"], undefined);
  r = await app.inject({
    method: "OPTIONS", url: "/x",
    headers: { origin: "https://bien.com", "access-control-request-method": "POST", "access-control-request-headers": "authorization" },
  });
  assert.equal(r.statusCode, 204);
  assert.equal(r.headers["access-control-allow-headers"], "authorization");
});

test("historial: lo de más de 26 semanas queda en un punto por mes", async () => {
  const { rows } = await pool.query("select id from products order by id limit 1");
  if (!rows.length) return; // base sin productos: nada que probar
  const id = rows[0].id as number;
  await pool.query("delete from price_history where product_id = $1 and sub_type = 'Prueba-compacto'", [id]);
  // 60 lunes seguidos hacia atrás.
  await pool.query(
    `insert into price_history (product_id, sub_type, week, market)
     select $1, 'Prueba-compacto', (date_trunc('week', current_date) - make_interval(weeks => n))::date, 10
     from generate_series(0, 59) n`,
    [id],
  );
  await compactHistory();
  const { rows: left } = await pool.query<{ week: string }>(
    "select week from price_history where product_id = $1 and sub_type = 'Prueba-compacto' order by week",
    [id],
  );
  const cutoff = new Date(Date.now() - 26 * 7 * 86400e3).toISOString().slice(0, 10);
  const old = left.filter((r) => r.week < cutoff);
  const recent = left.filter((r) => r.week >= cutoff);
  assert.ok(recent.length >= 26, `semanas recientes completas (${recent.length})`);
  assert.ok(old.every((r) => Number(r.week.slice(8, 10)) <= 7), "lo viejo solo el primer lunes del mes");
  assert.ok(old.length >= 6 && old.length <= 9, `un punto por mes (${old.length})`);
  await pool.query("delete from price_history where product_id = $1 and sub_type = 'Prueba-compacto'", [id]);
});
