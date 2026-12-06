// Fila de eBay con una página falsa: guarda ventas filtradas por idioma y se detiene si eBay manda a iniciar sesión.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/db.js";
import { migrate } from "../src/migrate.js";
import { runQueue } from "../src/sync/ebay-queue.js";

const GAME = 990068, SET = 990068;
const li = (title: string, price: string) =>
  `<li class="s-card"><div class="s-card__caption"><span>Sold  Dec 1, 2026</span></div><div class="s-card__title"><span>${title}</span></div><span class="s-card__price">${price}</span></li>`;
const soldPage = `<ul class="srp-results">${li("Luffy OP05-119 Japanese NM", "$10.00")}${li("Luffy OP05-119 Japanese PSA 10", "$90.00")}${li("Luffy OP05-119 English", "$5.00")}${li("Luffy OP05-119 JPN SEC", "$12.00")}</ul>`;

async function cleanup() {
  await pool.query("delete from products where game_id = $1", [GAME]);
  await pool.query("delete from sets where id = $1", [SET]);
  await pool.query("delete from games where id = $1", [GAME]);
}
before(async () => {
  await migrate();
  await cleanup();
  await pool.query("insert into games (id, name, display_name) values ($1, 'T', 'T')", [GAME]);
  await pool.query("insert into sets (id, game_id, name) values ($1, $2, 'S')", [SET, GAME]);
  await pool.query("insert into products (id, game_id, set_id, name, number) values (990681, $1, $2, 'Monkey.D.Luffy', 'OP05-119'), (990682, $1, $2, 'Nami', 'OP01-016')", [GAME, SET]);
  // Pedidas "en el futuro" para que sean las primeras de la fila sin tocar las demás.
  await pool.query("insert into ebay_sales (product_id, lang, requested_at) values (990681, 'jp', now() + interval '2 days'), (990682, 'jp', now() + interval '1 day')"
    + " on conflict (product_id, lang, grade) do update set requested_at = excluded.requested_at, priority = excluded.priority, fetched_at = null");
});
after(async () => { await cleanup(); await pool.end(); });

test("guarda solo ventas japonesas sueltas y se detiene al pedir sesión", async () => {
  const urls: string[] = [];
  const r = await runQueue({
    limit: 2, delayMs: () => 0,
    load: async (url) => {
      urls.push(url);
      return urls.length === 1 ? { html: soldPage, url, status: 200 } : { html: "<html>Sign in</html>", url: "https://signin.ebay.com/ws/eBayISAPI.dll?SignIn", status: 200 };
    },
  });
  assert.equal(r.ok, 1);
  assert.equal(r.blocked, true);
  assert.match(urls[0], /japanese/);
  const { rows } = await pool.query("select product_id, status, avg_price::float8 as avg from ebay_sales where product_id in (990681, 990682) order by 1");
  assert.deepEqual(rows, [{ product_id: 990681, status: "ok", avg: 11 }, { product_id: 990682, status: "blocked", avg: null }]);
});

test("API: fila pública y resultados del navegador con token", async () => {
  const { buildApp } = await import("../src/app.js");
  const app = await buildApp();
  process.env.EBAY_INGEST_TOKEN = "secreto-de-prueba";
  const prevFx = (await pool.query("select rate from fx_rates where currency = 'MXN'")).rows[0]?.rate;
  await pool.query("insert into fx_rates (currency, rate, updated_at) values ('MXN', 20, now()) on conflict (currency) do update set rate = 20");
  await pool.query("update ebay_sales set fetched_at = null, status = 'pending', requested_at = now() + interval '3 days' where product_id = 990682");
  const q = (await app.inject("/ebay/queue?limit=1")).json();
  assert.equal(q.items[0].product_id, 990682);
  assert.match(q.items[0].url, /LH_Sold=1/);
  const cards = [["Nami OP01-016 Japanese NM", "MXN $200.00", "Vendido  1 dic 2026"], ["Nami OP01-016 English", "$9.00", "Sold  Dec 1, 2026"], ["Shop on eBay", "$20.00", ""]];
  const send = (token: string) => app.inject({ method: "POST", url: "/ebay/results", headers: { "content-type": "text/plain" }, payload: JSON.stringify({ token, results: [{ product_id: 990682, lang: "jp", cards }] }) });
  assert.equal((await send("malo")).statusCode, 401);
  const ok = await send("secreto-de-prueba");
  assert.deepEqual(ok.json(), { saved: { ok: 1 } });
  const { rows } = await pool.query("select status, sales from ebay_sales where product_id = 990682 and lang = 'jp'");
  assert.equal(rows[0].status, "ok");
  assert.equal(rows[0].sales.length, 1);
  assert.equal(rows[0].sales[0].date, "1 dic 2026");
  assert.equal(rows[0].sales[0].price, 10);
  if (prevFx == null) await pool.query("delete from fx_rates where currency = 'MXN'");
  else await pool.query("update fx_rates set rate = $1 where currency = 'MXN'", [prevFx]);
  await app.close();
});
