// Normales japonesas con ventas que por su precio son de la alterna o de un premio: se quitan al guardar y al revisar.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/db.js";
import { migrate } from "../src/migrate.js";
import { normalCeiling, recheckJapanese, saveResult } from "../src/sync/ebay-queue.js";

const JP = 1080, EN = 80, SET_JP = 991080, SET_EN = 990080;
const ids = [991001, 991002, 991003, 991004, 990001, 990002];
async function cleanup() {
  await pool.query("delete from products where id = any($1::int[])", [ids]);
  await pool.query("delete from sets where id = any($1::int[])", [[SET_JP, SET_EN]]);
}
before(async () => {
  await migrate();
  await cleanup();
  for (const [id, name] of [[JP, "DBFW JP"], [EN, "DBFW"]] as const) {
    await pool.query("insert into games (id, name, display_name) values ($1, $2, $2) on conflict do nothing", [id, name]);
  }
  await pool.query("insert into sets (id, game_id, name) values ($1, $2, 'Cross Force'), ($3, $4, 'FB10: Cross Force')", [SET_JP, JP, SET_EN, EN]);
  await pool.query(
    `insert into products (id, game_id, set_id, name, number, is_card, main_market) values
       (991001, $1, $2, 'Cell', 'FB10-123', true, 189.99),
       (991002, $1, $2, 'Cell (Alternate Art)', 'FB10-123', true, 74.76),
       (991003, $1, $2, 'Son Goku', 'FB07-104', true, 288),
       (991004, $1, $2, 'Son Goku', 'FB04-129', true, 23.28),
       (990001, $3, $4, 'Son Goku', 'FB07-104', true, 3.71),
       (990002, $3, $4, 'Son Goku', 'FB04-129', true, 39.39)`,
    [JP, SET_JP, EN, SET_EN],
  );
  const sale = (price: number, title: string) => JSON.stringify([{ price, date: "Dec 1, 2026", title }]);
  await pool.query(
    `insert into ebay_sales (product_id, lang, grade, status, sales, avg_price, fetched_at) values
       (991001, 'jp', '', 'ok', $1::jsonb, 189.99, now()),
       (991003, 'jp', '', 'ok', $2::jsonb, 288, now()),
       (991004, 'jp', '', 'ok', $3::jsonb, 23.28, now()) on conflict (product_id, lang, grade) do update set status = excluded.status, sales = excluded.sales, avg_price = excluded.avg_price, fetched_at = excluded.fetched_at`,
    [sale(189.99, "[NM] Cell Dragon Ball Fusion World Japanese FB10-123 SY16"),
     sale(288, "Dragon Ball Fusion World Son Goku FB07-104 SR Ultimate Battle Promo Japanese JP"),
     sale(23.28, "Son Goku FB04-129 SCR Ultra Limit Dragon Ball Fusion World Japanese")],
  );
  for (const [id, m] of [[991001, 189.99], [991003, 288], [991004, 23.28]]) {
    await pool.query("insert into prices_current (product_id, sub_type, source, market) values ($1, 'Normal', 'ebay', $2)", [id, m]);
  }
});
after(async () => { await cleanup(); await pool.end(); });

test("tope: menor que la alterna japonesa y que 5 veces la normal en inglés", async () => {
  assert.equal(await normalCeiling(991001), 74.76);
  assert.equal(await normalCeiling(991003), 3.71 * 5);
  assert.equal(await normalCeiling(991002), null); // la alterna no tiene tope
});

test("revisar: quita precios de alterna o premio y deja los buenos", async () => {
  const r = await recheckJapanese();
  assert.ok(r.cleared >= 2);
  const { rows } = await pool.query("select id, main_market::float8 as m from products where id = any($1::int[]) order by id", [[991001, 991003, 991004]]);
  assert.deepEqual(rows, [{ id: 991001, m: null }, { id: 991003, m: null }, { id: 991004, m: 23.28 }]);
  const pc = await pool.query("select product_id from prices_current where product_id = any($1::int[]) order by 1", [[991001, 991003, 991004]]);
  assert.deepEqual(pc.rows.map((x) => x.product_id), [991004]);
});

test("al guardar: una venta con precio de alterna no cuenta", async () => {
  await saveResult({ product_id: 991001, lang: "jp", grade: "", query: "q" }, { sales: [
    { price: 150, date: null, title: "Cell FB10-123 Japanese" }, { price: 9, date: null, title: "Cell FB10-123 SCR Japanese" },
  ] });
  const { rows } = await pool.query("select status, avg_price::float8 as avg from ebay_sales where product_id = 991001 and lang = 'jp' and grade = ''");
  assert.deepEqual(rows[0], { status: "ok", avg: 9 });
});

test("PSA: fuera premios de torneo y precios de otra versión", async () => {
  await pool.query(
    `insert into ebay_sales (product_id, lang, grade, status, sales, avg_price, fetched_at) values (991003, 'jp', 'psa10', 'ok', $1::jsonb, 293, now()) on conflict (product_id, lang, grade) do update set status = excluded.status, sales = excluded.sales, avg_price = excluded.avg_price, fetched_at = excluded.fetched_at`,
    [JSON.stringify([
      { price: 200.5, date: "Dec 1, 2026", title: "2025 DRAGON BALL SUPER FUSION WORLD JAPANESE #FB07-104 SON GOKU PSA 10" },
      { price: 293, date: "Nov 13, 2026", title: "2025 DRAGON BALL SUPER FUSION WORLD JAPANESE #FB07-104 SON GOKU PSA 10" },
      { price: 342.4, date: "Nov 5, 2026", title: "PSA 10 Son Goku FB07-104 SR Ultimate Battle Promo Dragon Ball Fusion World Japan" },
    ])],
  );
  await pool.query("insert into prices_current (product_id, sub_type, source, market) values (991003, 'PSA 10', 'ebay', 293)");
  assert.equal(await normalCeiling(991003, "psa10"), 3.71 + 100);
  await recheckJapanese();
  const { rows } = await pool.query("select status from ebay_sales where product_id = 991003 and grade = 'psa10'");
  assert.equal(rows[0].status, "none");
  const pc = await pool.query("select 1 from prices_current where product_id = 991003 and sub_type = 'PSA 10'");
  assert.equal(pc.rowCount, 0);
});
