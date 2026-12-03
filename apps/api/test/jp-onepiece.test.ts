// Lista oficial de One Piece (Japón): lectura de series y cartas, nombres en inglés desde Asia y versión japonesa en la ficha.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/db.js";
import { migrate } from "../src/migrate.js";
import { Blocked, parseCards, parseSeries, productLink, releaseDate, setName, syncOnePieceJapan, variantName } from "../src/sync/jp-onepiece.js";

const card = (id: string, num: string, rarity: string, name: string, v = "261124") => `
  <dl class="modalCol" id="${id}"><dt><button class="scrollBtn">ボタン</button>
    <div class="infoCol"><span>${num}</span> | <span>${rarity}</span> | <span>CHARACTER</span></div>
    <div class="cardName">${name}</div></dt>
    <dd><div class="frontCol"><img class="lazy" src="/images/cardlist/dummy.gif" data-src="../images/cardlist/card/${id}.png?${v}" alt="${name}"></div></dd></dl>`;
const page = (series: [string, string][], selected: string, cards: string) => `<form><select name="series" id="series">
  ${series.map(([v, n]) => `<option value="${v}"${v === selected ? " selected" : ""}>${n}`).join("\n")}
  </select><select name="cost"><option value="1">1</select></form>${cards}`;

const JP_SERIES: [string, string][] = [["550118", "ブースターパック &lt;br class=&quot;spInline&quot;&gt;神の支配【OP-18】"], ["550001", "スタートデッキ 麦わらの一味【ST-01】"]];
const ASIA_SERIES: [string, string][] = [["556118", "BOOSTER PACK &lt;br class=&quot;spInline&quot;&gt;-The Dominance Of God- [OP-18]"], ["556001", "STARTER DECK -Straw Hat Crew- [ST-01]"]];

test("lee series y cartas de la página oficial", () => {
  assert.deepEqual(parseSeries(page(ASIA_SERIES, "556118", "")).map((s) => s.id), [556118, 556001]);
  const cards = parseCards(card("OP17-119_p2", "OP17-119", "SEC", "Loki") + card("ST01-001", "ST01-001", "L", "Monkey.D.Luffy"), "https://www.onepiece-cardgame.com");
  assert.equal(cards.length, 2);
  assert.deepEqual(cards[0], { key: "OP17-119_p2", number: "OP17-119", rarity: "SEC", type: "CHARACTER", name: "Loki", image: "https://www.onepiece-cardgame.com/images/cardlist/card/OP17-119_p2.png?261124" });
  assert.deepEqual(setName("BOOSTER PACK <br class=\"spInline\">-The Dominance Of God- [OP-18]".replace(/<[^>]*>/g, " ")), { name: "The Dominance Of God", code: "OP-18" });
  assert.deepEqual(setName("Promotion card"), { name: "Promotion card", code: null });
  assert.equal(variantName("Loki", "OP17-119"), "Loki");
  assert.equal(variantName("Loki", "OP17-119_p1"), "Loki (Alternate Art)");
  assert.equal(variantName("Loki", "OP17-119_p2"), "Loki (Alternate Art 2)");
  assert.equal(variantName("Loki", "OP17-119_r1"), "Loki");
  assert.equal(productLink('<a href="./?search=true&series=550118" class="getInfoBtn">x</a><a href="/products/op18.html" class="getInfoBtn">'), "/products/op18.html");
  assert.equal(releaseDate("<p>2026年11月21日[土]発売</p><p>2026年11月6日(金) ～</p>"), "2026-11-21");
  assert.equal(productLink('<a href="/products/">x</a><a href="/products/boosters/op01.php">'), "/products/boosters/op01.php");
  assert.equal(releaseDate('<h4 class="prodStatusTit">発売日</h4>\n  <div class="prodStatusContents">2022.07.22(金)</div>'), "2022-07-22");
});

const EN_SET = 990168, EN_GAME = 68;
async function cleanup() {
  await pool.query("delete from products where game_id = 1068 or set_id = $1", [EN_SET]);
  await pool.query("delete from jp_products");
  await pool.query("delete from sets where game_id = 1068 or id = $1", [EN_SET]);
}
before(async () => {
  await migrate();
  await cleanup();
  await pool.query("insert into games (id, name, display_name, enabled) values (68, 'One Piece Card Game', 'One Piece Card Game', true) on conflict do nothing");
  await pool.query("insert into sets (id, game_id, name) values ($1, $2, 'Romance Dawn')", [EN_SET, EN_GAME]);
  await pool.query("insert into products (id, game_id, set_id, name, clean_name, number, is_card) values (990169, $1, $2, 'Monkey.D.Luffy', 'Monkey.D.Luffy', 'ST01-001', true)", [EN_GAME, EN_SET]);
});
after(async () => { await cleanup(); await pool.end(); });

test("guarda sets y cartas japonesas, con nombre de Asia o de nuestra BD, y liga las versiones", async () => {
  const pages: Record<string, string> = {
    "https://www.onepiece-cardgame.com/cardlist/": page(JP_SERIES, "550118", ""),
    "https://www.onepiece-cardgame.com/cardlist/?series=550118": page(JP_SERIES, "550118", card("OP18-001", "OP18-001", "L", "ルフィ") + card("OP18-001_p1", "OP18-001", "L", "ルフィ") + card("ST01-001_p9", "ST01-001", "L", "ルフィ") + '<a href="/products/op18.html">'),
    "https://www.onepiece-cardgame.com/products/op18.html": "<p>2026年11月21日[土]発売</p>",
    "https://asia-en.onepiece-cardgame.com/cardlist/?series=556118": page(ASIA_SERIES, "556118", card("OP18-001", "OP18-001", "L", "Monkey.D.Luffy") + card("OP18-001_p1", "OP18-001", "L", "Monkey.D.Luffy")),
    "https://www.onepiece-cardgame.com/cardlist/?series=550001": page(JP_SERIES, "550001", card("ST01-001", "ST01-001", "L", "モンキー・D・ルフィ") + card("ST01-001_p9", "ST01-001", "L", "x")),
  };
  const stats = await syncOnePieceJapan({ delayMs: 0, load: async (url) => {
    if (url in pages) return pages[url];
    throw new Error("404");
  } });
  assert.deepEqual(stats, { series: 2, cards: 4, new: 4, blocked: false });
  const { rows } = await pool.query("select p.name, p.number, s.name as set_name, s.abbreviation, s.published_on, p.extended->>'jp_name' as jp from products p join sets s on s.id = p.set_id where p.game_id = 1068 order by p.extended->>'card_key'");
  assert.deepEqual(rows, [
    { name: "Monkey.D.Luffy", number: "OP18-001", set_name: "The Dominance Of God", abbreviation: "OP-18", published_on: "2026-11-21", jp: "ルフィ" },
    { name: "Monkey.D.Luffy (Alternate Art)", number: "OP18-001", set_name: "The Dominance Of God", abbreviation: "OP-18", published_on: "2026-11-21", jp: "ルフィ" },
    // Sin Asia: el nombre en inglés sale de nuestra BD por número. La versión _p9 se queda en ST-01 (serie más vieja).
    { name: "Monkey.D.Luffy", number: "ST01-001", set_name: "Starter Deck Mugiwara no Ichimi", abbreviation: "ST-01", published_on: null, jp: "モンキー・D・ルフィ" },
    { name: "Monkey.D.Luffy (Alternate Art 9)", number: "ST01-001", set_name: "Starter Deck Mugiwara no Ichimi", abbreviation: "ST-01", published_on: null, jp: "x" },
  ]);

  const { buildApp } = await import("../src/app.js");
  const app = await buildApp();
  const en = (await app.inject("/cards/990169")).json();
  assert.equal(en.other_versions.lang, "jp");
  assert.equal(en.other_versions.cards.length, 2); // ST01-001 y su _p9 (OP18-001 es otra carta)
  const jpId = en.other_versions.cards[0].id;
  const jp = (await app.inject(`/cards/${jpId}`)).json();
  assert.ok(jp.other_versions.cards.some((c: { id: number }) => c.id === 990169));
  assert.equal(jp.other_versions.lang, "en");
  // Sus ventas de eBay siempre son de la versión japonesa.
  const ebay = await app.inject(`/cards/${jpId}/ebay`);
  assert.equal(ebay.json().lang, "jp");

  // Un segundo paso no duplica cartas; si el sitio bloquea, se detiene.
  const again = await syncOnePieceJapan({ delayMs: 0, load: async (url) => { if (url.includes("series=550001")) throw new Blocked("403"); if (url in pages) return pages[url]; throw new Error("404"); } });
  assert.equal(again.blocked, true);
  assert.equal(again.new, 0);
  await app.close();
});
