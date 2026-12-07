// Analítica anónima: rutas normalizadas y conteo por día.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/db.js";
import { migrate } from "../src/migrate.js";
import { buildApp } from "../src/app.js";
import { cleanSource, deviceOf, normalizeRoute, viewSummary } from "../src/analytics.js";

process.env.NODE_ENV = "test";
let app: Awaited<ReturnType<typeof buildApp>>;

before(async () => {
  await migrate();
  await pool.query("delete from page_views where day = current_date and route in ('/planes', 'otra')");
  app = await buildApp();
});
after(async () => {
  await pool.query("delete from page_views where day = current_date and route in ('/planes', 'otra')");
  await pool.query("delete from visits where route = '/planes'");
  await app.close();
  await pool.end();
});

test("normalizeRoute agrupa por tipo de página", () => {
  assert.equal(normalizeRoute("/card/123"), "/card/[id]");
  assert.equal(normalizeRoute("/card/123-charizard-ex-obsidian-flames"), "/card/[id]");
  assert.equal(normalizeRoute("/precios/pokemon"), "/precios/[game]");
  assert.equal(normalizeRoute("/set/45?x=1"), "/set/[id]");
  assert.equal(normalizeRoute("/"), "/");
  assert.equal(normalizeRoute("/buscar/"), "/buscar");
  assert.equal(normalizeRoute("/cualquier/cosa"), "otra");
  assert.equal(normalizeRoute("/card/abc"), "otra");
  assert.equal(normalizeRoute(42), "otra");
});

test("POST /events/view cuenta visitas sin sesión", async () => {
  for (let i = 0; i < 2; i++) {
    const r = await app.inject({ method: "POST", url: "/events/view", payload: { path: "/planes" } });
    assert.equal(r.statusCode, 204);
  }
  await app.inject({ method: "POST", url: "/events/view", payload: { path: "<script>" } });
  const s = await viewSummary(1);
  assert.equal(s.routes.find((r) => r.route === "/planes")?.views, 2);
  assert.ok(s.routes.some((r) => r.route === "otra"));
  assert.ok(s.users.total >= 0);
});

test("cleanSource deja solo el dominio y deviceOf distingue celular", () => {
  assert.equal(cleanSource("https://www.google.com/search?q=x"), "google.com");
  assert.equal(cleanSource("l.instagram.com"), "instagram.com");
  assert.equal(cleanSource("<script>alert(1)</script>"), null);
  assert.equal(cleanSource(""), null);
  assert.equal(deviceOf("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile"), "celular");
  assert.equal(deviceOf("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140"), "escritorio");
});

test("POST /events/view guarda la visita detallada sin IP ni bots", async () => {
  await pool.query("delete from visits where route = '/planes'");
  const ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140";
  await app.inject({ method: "POST", url: "/events/view", headers: { "user-agent": ua },
    payload: { path: "/planes", ref: "https://www.google.com/x", nuevo: true, cuenta: false, lang: "es-MX" } });
  await app.inject({ method: "POST", url: "/events/view", headers: { "user-agent": ua }, payload: { path: "/planes" } });
  await app.inject({ method: "POST", url: "/events/view", headers: { "user-agent": "Googlebot/2.1" }, payload: { path: "/planes" } });
  const { rows } = await pool.query("select * from visits where route = '/planes' order by ts");
  assert.equal(rows.length, 2);
  assert.equal(rows[0].source, "google.com");
  assert.equal(rows[0].is_new, true);
  assert.equal(rows[0].device, "escritorio");
  assert.equal(rows[0].lang, "es");
  assert.equal(rows[0].visitor, rows[1].visitor);
  assert.match(rows[0].visitor, /^[a-f0-9]{16}$/);
  assert.ok(!JSON.stringify(rows).includes("127.0.0.1"));
});
