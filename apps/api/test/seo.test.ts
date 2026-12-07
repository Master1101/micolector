// SEO: HTML de cada carta y set con su título, y mapa del sitio. Usa ids altos de prueba y borra todo al final.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/db.js";
import { migrate } from "../src/migrate.js";
import { buildApp } from "../src/app.js";
import { renderPage, setPageTemplate } from "../src/seo.js";
import * as apiSlug from "../src/slug.js";
import * as appSlug from "../../app/src/lib/slug.js";

process.env.NODE_ENV = "test";
const GAME = 990003, SET = 990003, CARD = 990301;
const TEMPLATE =
  '<!DOCTYPE html><html><head><meta charset="utf-8"><title>TCG Hits · Precios</title>' +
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
  await pool.query("insert into games (id, name, display_name, enabled) values ($1, 'TestSeo', 'Juego SEO Card Game (Japón)', true)", [GAME]);
  await pool.query("insert into sets (id, game_id, name) values ($1, $2, 'Set <SEO>')", [SET, GAME]);
  await pool.query(
    `insert into products (id, game_id, set_id, name, number, is_card, image_url, main_market, main_change_pct)
     values ($1, $2, $3, 'Dragón "Rojo"', '7/99', true, 'https://img.test/7_200w.jpg', 12.5, -3.2),
            ($4, $2, $3, 'Lobo', '8/99', true, null, 3, null)`,
    [CARD, GAME, SET, CARD + 1],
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
  assert.match(html, /<link rel="canonical" href="https:\/\/micolector\.ogcmaster11\.workers\.dev\/card\/1">/);
  assert.match(html, /og:image" content="https:\/\/i\/x\.jpg"/);
  assert.equal((html.match(/<title>/g) ?? []).length, 1);
});

const CARD_PATH = `/card/${CARD}-dragon-rojo-set-seo`;
const SET_PATH = `/set/${SET}-set-seo`;

test("links con nombre: la app y la API los arman igual", () => {
  assert.equal(apiSlug.slugify('Dragón "Rojo" & Cía: Ex/Alt'), "dragon-rojo-and-cia-ex-alt");
  assert.equal(apiSlug.gameSlug("One Piece Card Game (Japón)"), "one-piece-japon");
  assert.equal(apiSlug.gameSlug("Pokémon"), "pokemon");
  assert.equal(apiSlug.gameSlug("Magic: The Gathering"), "magic-the-gathering");
  assert.equal(apiSlug.cardPath({ id: 5, name: "ポケモン", set_name: "" }), "/card/5");
  assert.ok(apiSlug.slugify("a ".repeat(100), 20).length <= 20);
  assert.equal(appSlug.idOf("123-charizard"), 123);
  const samples = ["Charizard ex", "Monkey.D.Luffy (Alternate Art) (Japón)", "Yu-Gi-Oh!", "Dragón Ball Super CCG", "x".repeat(200), "  ", "Ö & ñ"];
  for (const t of samples) {
    assert.equal(appSlug.slugify(t), apiSlug.slugify(t));
    assert.equal(appSlug.gameSlug(t), apiSlug.gameSlug(t));
    assert.equal(appSlug.setPath({ id: 1, name: t }), apiSlug.setPath({ id: 1, name: t }));
    assert.equal(appSlug.cardPath({ id: 1, name: t, set_name: "Set 1" }), apiSlug.cardPath({ id: 1, name: t, set_name: "Set 1" }));
  }
});

test("ficha de carta trae su nombre, precio, foto y resumen en el HTML", async () => {
  const r = await app.inject({ url: `/seo/card/${CARD_PATH.slice(6)}` });
  assert.equal(r.statusCode, 200);
  assert.match(r.headers["content-type"] as string, /text\/html/);
  assert.match(r.headers["cache-control"] as string, /s-maxage/);
  assert.match(r.body, /<title>Dragón &quot;Rojo&quot; 7\/99 · Set &lt;SEO&gt; · precio \| TCG Hits<\/title>/);
  assert.match(r.body, /US\$12\.50/);
  assert.match(r.body, /Bajó 3\.2%/);
  assert.match(r.body, /og:image" content="https:\/\/img\.test\/7_400w\.jpg"/);
  assert.match(r.body, new RegExp(`<link rel="canonical" href="https://micolector.ogcmaster11.workers.dev${CARD_PATH}">`));
  assert.match(r.body, /application\/ld\+json/);
  assert.match(r.body, /"@type":"BreadcrumbList"/);
  // Resumen dentro de #root: foto con texto alternativo, h1 y links al juego, al set y a otras cartas.
  assert.match(r.body, /<div id="root"><div id="mc-seo">/);
  assert.match(r.body, /<h1>Precio de Dragón &quot;Rojo&quot; 7\/99<\/h1>/);
  assert.match(r.body, /<img src="https:\/\/img\.test\/7_400w\.jpg" alt="Dragón &quot;Rojo&quot; 7\/99 - Set &lt;SEO&gt; \(Juego SEO \(Japón\)\)"/);
  assert.match(r.body, /href="\/precios\/juego-seo-japon"/);
  assert.match(r.body, new RegExp(`href="${SET_PATH}"`));
  assert.match(r.body, new RegExp(`href="/card/${CARD + 1}-lobo-set-seo"`));
});

test("link sin nombre o con nombre viejo redirige al correcto (301)", async () => {
  for (const raw of [String(CARD), `${CARD}-otro-nombre`]) {
    const r = await app.inject({ url: `/seo/card/${raw}` });
    assert.equal(r.statusCode, 301);
    assert.equal(r.headers.location, CARD_PATH);
  }
  const s = await app.inject({ url: `/seo/set/${SET}` });
  assert.equal(s.statusCode, 301);
  assert.equal(s.headers.location, SET_PATH);
});

test("set, juego y páginas inexistentes", async () => {
  const s = await app.inject({ url: `/seo/set/${SET_PATH.slice(5)}` });
  assert.equal(s.statusCode, 200);
  assert.match(s.body, /<title>Set &lt;SEO&gt; \(Juego SEO \(Japón\)\) · precios de cartas/);
  assert.match(s.body, new RegExp(`href="${CARD_PATH}"`));
  const g = await app.inject({ url: "/seo/precios/juego-seo-japon" });
  assert.equal(g.statusCode, 200);
  assert.match(g.body, /<title>Precios de cartas Juego SEO \(Japón\) en México \(MXN\)/);
  assert.match(g.body, /<h1>Precios de cartas Juego SEO \(Japón\)<\/h1>/);
  assert.match(g.body, new RegExp(`href="${CARD_PATH}"`));
  assert.match(g.body, new RegExp(`href="${SET_PATH}"`));
  assert.match(g.body, /"@type":"CollectionPage"/);
  for (const url of ["/seo/card/999999999", "/seo/set/abc", "/seo/card/12%3Cx", "/seo/precios/no-existe", "/seo/precios/%3Cb%3E"]) {
    const r = await app.inject({ url });
    assert.equal(r.statusCode, 200, url);
    assert.equal(r.body, TEMPLATE, url);
  }
});

test("mapa del sitio: índice, páginas, sets y cartas con foto", async () => {
  const idx = await app.inject({ url: "/sitemap.xml" });
  assert.equal(idx.statusCode, 200);
  assert.match(idx.headers["content-type"] as string, /xml/);
  assert.match(idx.body, /<sitemapindex/);
  assert.match(idx.body, /<loc>https:\/\/micolector\.ogcmaster11\.workers\.dev\/sitemap-cartas-1\.xml<\/loc>/);
  const pages = await app.inject({ url: "/sitemap-paginas.xml" });
  assert.match(pages.body, /<loc>https:\/\/micolector\.ogcmaster11\.workers\.dev\/precios\/juego-seo-japon<\/loc>/);
  const sets = await app.inject({ url: "/sitemap-sets.xml" });
  assert.match(sets.body, new RegExp(`<loc>https://micolector.ogcmaster11.workers.dev${SET_PATH}</loc>`));
  // Las cartas van por id; las de prueba quedan en alguna página.
  const n = (idx.body.match(/sitemap-cartas-/g) ?? []).length;
  let found = "";
  for (let i = 1; i <= n && !found; i++) {
    const r = await app.inject({ url: `/sitemap-cartas-${i}.xml` });
    if (r.body.includes(CARD_PATH)) found = r.body;
  }
  assert.match(found, new RegExp(`<url><loc>https://micolector.ogcmaster11.workers.dev${CARD_PATH}</loc><image:image><image:loc>https://img.test/7_400w.jpg</image:loc></image:image></url>`));
  assert.match(found, /xmlns:image=/);
  assert.equal((await app.inject({ url: "/sitemap-cartas-99999.xml" })).statusCode, 404);
  assert.equal((await app.inject({ url: "/sitemap-otra.xml" })).statusCode, 404);
});

test("el JSON de la API no sale en buscadores", async () => {
  const r = await app.inject({ url: "/health" });
  assert.equal(r.headers["x-robots-tag"], "noindex");
});
