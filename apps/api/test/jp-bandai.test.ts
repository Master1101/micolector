// Listas oficiales de Bandai (Digimon, Fusion World, Union Arena, Gundam): series, cartas por imagen y nombres en inglés.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/db.js";
import { migrate } from "../src/migrate.js";
import { BANDAI, parseCardImages, parseSeriesAny, setKey, syncBandaiJapan } from "../src/sync/jp-bandai.js";
import { numberKey } from "../src/sync/jp-onepiece.js";

test("lee series y cartas de las distintas listas", () => {
  assert.deepEqual(parseSeriesAny('<select name="category"><option value="503042" selected>ブースターパック IGNITION OF X【BT-27】</option></select><li data-val="">ALL</li><li data-val="584012" class="is-active">REACH THE GOD [FB12]</li><li data-val="584012">x</li>'),
    [{ id: 503042, name: "ブースターパック IGNITION OF X【BT-27】" }, { id: 584012, name: "REACH THE GOD [FB12]" }]);
  // Fusion World: src de relleno y data-src con la carta; el alt trae número y nombre. "_f" (frente) se quita.
  const fw = parseCardImages('<img class="lazy" src="../../images/cards/card/noimage.webp" data-src="../../images/cards/card/jp/FB12-001_f_p1.webp" alt="FB12-001 ベジータ"><img src="../../images/cards/card/jp/FB12-002.webp" alt="FB12-002 悟空">', "https://www.dbs-cardgame.com/fw/jp/cardlist/?x=1");
  assert.deepEqual(fw.map((c) => [c.key, c.number, c.name, c.image]), [
    ["FB12-001_p1", "FB12-001", "ベジータ", "https://www.dbs-cardgame.com/fw/images/cards/card/jp/FB12-001_f_p1.webp"],
    ["FB12-002", "FB12-002", "悟空", "https://www.dbs-cardgame.com/fw/images/cards/card/jp/FB12-002.webp"],
  ]);
  // Digimon: alt con el número pegado, rareza en la ventana de detalle, imagen repetida una sola vez.
  const dg = parseCardImages('<img src="../images/cardlist/card/BT27-001.png?04" alt="BT27-001グリモン"><div class="popupCol" id="BT27-001"><li class="cardNo"> BT27-001 </li><li class="cardRarity"> C </li><img src="../images/cardlist/card/BT27-001.png?04" alt="BT27-001グリモン"></div>', "https://digimoncard.com/cards/");
  assert.deepEqual(dg.map((c) => [c.key, c.name, c.rarity]), [["BT27-001", "グリモン", "C"]]);
  // Union Arena: el número lleva "/" en vez de "_".
  const ua = parseCardImages('<img class="lazy" src="/x/dummy.gif" data-src="/jp/images/cardlist/card/UA01ST_CGH-1-001.png?v9" alt="UA01ST/CGH-1-001 扇 要">', "https://www.unionarena-tcg.com/jp/cardlist/", BANDAI.find((b) => b.key === "unionarena")!.number);
  assert.deepEqual(ua.map((c) => [c.number, c.name]), [["UA01ST/CGH-1-001", "扇 要"]]);
  assert.equal(numberKey("BT1-010 R"), "BT1-010");
  assert.equal(numberKey("UE04BT/CGH-1-017"), numberKey("UA01ST/CGH-1-017"));
  assert.equal(setKey("BT-01"), setKey("BT01"));
  assert.equal(setKey("UA01ST"), "UE1ST");
});

const EN_SET = 990263;
const gundam = BANDAI.find((b) => b.key === "gundam")!;
async function cleanup() {
  await pool.query("delete from products where game_id = 1086 or set_id = $1", [EN_SET]);
  await pool.query("delete from jp_products where source = 'gundam'");
  await pool.query("delete from sets where game_id = 1086 or id = $1", [EN_SET]);
}
before(async () => {
  await migrate();
  await cleanup();
  await pool.query("insert into games (id, name, display_name, enabled) values (86, 'Gundam Card Game', 'Gundam Card Game', true) on conflict do nothing");
  await pool.query("insert into sets (id, game_id, name, abbreviation) values ($1, 86, 'Newtype Rising', 'GD01')", [EN_SET]);
  await pool.query("insert into products (id, game_id, set_id, name, number, is_card) values (990264, 86, $1, 'Gundam - GD01-001 (Alternate Art)', 'GD01-001', true), (990265, 86, $1, 'Gundam', 'GD01-001', true)", [EN_SET]);
});
after(async () => { await cleanup(); await pool.end(); });

test("guarda el juego japonés con nombres de carta y set en inglés", async () => {
  const pages: Record<string, string> = {
    [gundam.index]: '<li data-val="615101">ニュータイプの息吹 [GD01]</li><li data-val="615901">プロモーションカード</li>',
    [gundam.seriesUrl(615101)]: '<img data-src="../images/cards/card/GD01-001.webp?1" alt="ガンダム"><img data-src="../images/cards/card/GD01-001_p1.webp?1" alt="ガンダム"><img data-src="../images/cards/card/GD01-999.webp?1" alt="ザク">',
    [gundam.seriesUrl(615901)]: '<img data-src="../images/cards/card/GD01-001_p1.webp?1" alt="ガンダム"><img data-src="../images/cards/card/GD01-001_p3.webp?1" alt="ガンダム">',
  };
  const st = await syncBandaiJapan(gundam, { delayMs: 0, load: async (u) => { if (u in pages) return pages[u]; throw new Error(`404 ${u}`); } });
  assert.deepEqual(st, { game: "gundam", series: 2, cards: 4, new: 4, blocked: false });
  const { rows } = await pool.query("select p.name, p.number, s.name as set_name, p.image_url from products p join sets s on s.id = p.set_id where p.game_id = 1086 order by p.id");
  assert.deepEqual(rows.map((r) => [r.name, r.number, r.set_name]), [
    ["Gundam", "GD01-001", "Newtype Rising"],
    ["Gundam (Alternate Art)", "GD01-001", "Newtype Rising"],
    ["Zaku", "GD01-999", "Newtype Rising"], // aún sin versión en inglés
    ["Gundam (Alternate Art 3)", "GD01-001", "Promotion Card"],
  ]);
  assert.equal(rows[0].image_url, "https://www.gundam-gcg.com/jp/images/cards/card/GD01-001.webp?1");
  const { buildApp } = await import("../src/app.js");
  const app = await buildApp();
  const en = (await app.inject("/cards/990265")).json();
  assert.equal(en.other_versions.lang, "jp");
  assert.equal(en.other_versions.cards.length, 3);
  await app.close();
});
