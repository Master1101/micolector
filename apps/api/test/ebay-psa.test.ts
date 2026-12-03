// Certificadas PSA y precio de eBay para los juegos japoneses sin TCGplayer.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/db.js";
import { migrate } from "../src/migrate.js";
import { ebayQuery, gradeOf, keepSale } from "../src/ebay.js";
import { pickQueue, saveResult } from "../src/sync/ebay-queue.js";
import { addItems, getPortfolio } from "../src/portfolio.js";

const SET = 990900, JP = 990901, JP_COMMON = 990902, EN = 990903, USER = 990900;

async function cleanup() {
  await pool.query("delete from users where id = $1", [USER]);
  await pool.query("delete from products where set_id = $1", [SET]);
  await pool.query("delete from sets where id = $1", [SET]);
}
before(async () => {
  await migrate();
  await cleanup();
  await pool.query("insert into sets (id, game_id, name, published_on) values ($1, 1068, 'Set prueba', '2099-01-01')", [SET]);
  await pool.query(
    `insert into products (id, game_id, set_id, name, number, rarity, is_card) values
     ($2, 1068, $1, 'Monkey.D.Luffy (Alternate Art)', 'OP99-001', 'SEC', true),
     ($3, 1068, $1, 'Nami', 'OP99-002', 'C', true),
     ($4, 1068, $1, 'Zoro', 'OP99-003', 'C', true)`,
    [SET, JP, JP_COMMON, EN],
  );
  await pool.query("insert into users (id, email, password_hash) values ($1, 'psa-prueba@example.com', 'x')", [USER]);
});
after(async () => { await cleanup(); await pool.end(); });

test("búsqueda y filtro de certificadas: solo PSA del grado pedido", () => {
  assert.equal(gradeOf("PSA 10"), "psa10");
  assert.equal(gradeOf("psa9"), "psa9");
  assert.equal(gradeOf("Holofoil"), "");
  assert.equal(gradeOf("PSA 11"), null);
  const q = ebayQuery("Charizard", "4/102", "Base Set", "en", "psa10");
  assert.match(q, / PSA 10 /);
  assert.doesNotMatch(q, /"/);
  assert.doesNotMatch(q, /-psa/);
  assert.match(q, /-bgs/);
  const keep = (t: string, g: "psa10" | "psa9" = "psa10") => keepSale(t, "en", "Charizard", "Base Set", "4/102", g);
  assert.ok(keep("Charizard 4/102 Base Set PSA 10 Gem Mint"));
  assert.ok(keep("PSA 10 GEM MINT Charizard 4/102"));
  assert.ok(keep("Charizard 4/102 PSA10"));
  assert.ok(!keep("Charizard 4/102 PSA 9 Mint"));
  assert.ok(keep("Charizard 4/102 PSA 9 Mint", "psa9"));
  assert.ok(!keep("Charizard 4/102 BGS 10 not PSA 10"));
  assert.ok(!keep("Charizard 4/102 Japanese PSA 10"));
  assert.ok(!keep("Charizard 4/102 Base Set Holo NM"));
  // Las sueltas siguen sin certificadas.
  assert.ok(!keepSale("Charizard 4/102 PSA 10", "en", "Charizard", "Base Set", "4/102"));
});

test("fila: portafolio (suelta y PSA) primero, luego japonesas raras; las comunes no entran", async () => {
  await addItems(USER, [{ product_id: EN, sub_type: "PSA 10" }, { product_id: JP_COMMON }]);
  await assert.rejects(addItems(USER, [{ product_id: EN, sub_type: "PSA 12" }]));
  const items = await pickQueue(600);
  const mine = items.filter((i) => [JP, JP_COMMON, EN].includes(i.product_id));
  assert.ok(mine.some((i) => i.product_id === EN && i.grade === "psa10" && /PSA\+10/.test(i.url)));
  assert.ok(mine.some((i) => i.product_id === JP), "la SEC alterna entra como relleno");
  const pos = (id: number) => mine.findIndex((i) => i.product_id === id);
  assert.ok(pos(EN) < pos(JP) && pos(JP_COMMON) < pos(JP), "portafolio antes que relleno");
  const { rows } = await pool.query("select count(*)::int as n from ebay_sales where product_id = $1", [JP_COMMON]);
  assert.equal(rows[0].n, 1, "la común solo entra porque está en el portafolio");
});

test("la mediana de eBay se vuelve el precio de la japonesa y de la PSA en el portafolio", async () => {
  const sale = (price: number) => ({ price, date: null, title: "x" });
  await saveResult({ product_id: JP_COMMON, lang: "jp", grade: "", query: "q" }, { sales: [sale(10), sale(12), sale(50)] });
  await saveResult({ product_id: EN, lang: "jp", grade: "psa10", query: "q" }, { sales: [sale(200)] });
  const p = await pool.query("select main_market::float8 as m, main_sub_type from products where id = $1", [JP_COMMON]);
  assert.deepEqual(p.rows[0], { m: 12, main_sub_type: "Normal" });
  const pc = await pool.query("select sub_type, source, market::float8 as market from prices_current where product_id = $1", [EN]);
  assert.deepEqual(pc.rows, [{ sub_type: "PSA 10", source: "ebay", market: 200 }]);
  const port = await getPortfolio(USER);
  assert.equal(port.summary.value, 212);
  // La PSA no cambia el precio principal de la carta.
  const en = await pool.query("select main_market from products where id = $1", [EN]);
  assert.equal(en.rows[0].main_market, null);
});
