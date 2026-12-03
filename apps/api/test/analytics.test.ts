// Analítica anónima: rutas normalizadas y conteo por día.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/db.js";
import { migrate } from "../src/migrate.js";
import { buildApp } from "../src/app.js";
import { normalizeRoute, viewSummary } from "../src/analytics.js";

process.env.NODE_ENV = "test";
let app: Awaited<ReturnType<typeof buildApp>>;

before(async () => {
  await migrate();
  await pool.query("delete from page_views where day = current_date and route in ('/planes', 'otra')");
  app = await buildApp();
});
after(async () => {
  await pool.query("delete from page_views where day = current_date and route in ('/planes', 'otra')");
  await app.close();
  await pool.end();
});

test("normalizeRoute agrupa por tipo de página", () => {
  assert.equal(normalizeRoute("/card/123"), "/card/[id]");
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
