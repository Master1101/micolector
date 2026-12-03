// SEO: HTML de cada carta y set con su título, y mapa del sitio. Usa ids altos de prueba y borra todo al final.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/db.js";
import { migrate } from "../src/migrate.js";
import { buildApp } from "../src/app.js";
import { renderPage, setPageTemplate } from "../src/seo.js";

process.env.NODE_ENV = "test";
const GAME = 990003, SET = 990003, CARD = 990301;
const TEMPLATE =
  '<!DOCTYPE html><html><head><meta charset="utf-8"><title>MiColector · Precios</title>' +
  '<meta name="description" content="genérica"><meta property="og:title" content="genérico"></head><body><div id="root"></div></body></html>';
let app: Awaited<ReturnType<typeof buildApp>>;

async function cleanup() {
  await pool.query("delete from products where game_id = $1", [GAME]);
  await pool.query("delete from sets where id = $1", [SET]);
  await pool.query("delete from games where id = $1", [GAME]);
}

before(async () => {
  await migrate();
  await cleanup();
  await pool.query("insert into games (id, name, display_name, enabled) values ($1, 'TestSeo', 'Juego SEO', true)", [GAME]);
  await pool.query("insert into sets (id, game_id, name) values ($1, $2, 'Set <SEO>')", [SET, GAME]);
  await pool.query(
    `insert into products (id, game_id, set_id, name, number, is_card, image_url, main_market, main_change_pct)
     values ($1, $2, $3, 'Dragón "Rojo"', '7/99', true, 'https://img.test/7.jpg', 12.5, -3.2)`,
    [CARD, GAME, SET],
  );
  setPageTemplate(TEMPLATE);
  app = await buildApp();
});

after(async () => {
  await cleanup();
  setPageTemplate(null);
  await app.close();
  await pool.end();
});

test("renderPage cambia título y metas, y escapa el texto", () => {
  const html = renderPage(TEMPLATE, { title: 'A <b> & "c"', description: "d", path: "/card/1", image: "https://i/x.jpg" });
  assert.match(html, /<title>A &lt;b&gt; &amp; &quot;c&quot;<\/title>/);
  assert.doesNotMatch(html, /genéric/);
  assert.match(html, /<link rel="canonical" href="https:\/\/micolector\.vercel\.app\/card\/1">/);
  assert.match(html, /og:image" content="https:\/\/i\/x\.jpg"/);
  assert.equal((html.match(/<title>/g) ?? []).length, 1);
});

test("ficha de carta trae su nombre, precio e imagen en el HTML", async () => {
  const r = await app.inject({ url: `/seo/card/${CARD}` });
  assert.equal(r.statusCode, 200);
  assert.match(r.headers["content-type"] as string, /text\/html/);
  assert.match(r.headers["cache-control"] as string, /s-maxage/);
  assert.match(r.body, /<title>Dragón &quot;Rojo&quot; 7\/99 · Set &lt;SEO&gt; · precio \| MiColector<\/title>/);
  assert.match(r.body, /US\$12\.50/);
  assert.match(r.body, /Bajó 3\.2%/);
  assert.match(r.body, /og:image" content="https:\/\/img\.test\/7\.jpg"/);
  assert.match(r.body, /application\/ld\+json/);
  assert.match(r.body, /<div id="root">/);
});

test("set y páginas inexistentes", async () => {
  const s = await app.inject({ url: `/seo/set/${SET}` });
  assert.match(s.body, /<title>Set &lt;SEO&gt; \(Juego SEO\) · precios de cartas/);
  const missing = await app.inject({ url: "/seo/card/999999999" });
  assert.equal(missing.statusCode, 200);
  assert.equal(missing.body, TEMPLATE);
  const bad = await app.inject({ url: "/seo/set/abc" });
  assert.equal(bad.body, TEMPLATE);
});

test("sitemap incluye sets y cartas con precio", async () => {
  const r = await app.inject({ url: "/sitemap.xml" });
  assert.equal(r.statusCode, 200);
  assert.match(r.headers["content-type"] as string, /xml/);
  assert.match(r.body, new RegExp(`<loc>https://micolector.vercel.app/set/${SET}</loc>`));
  assert.match(r.body, /<urlset/);
});
