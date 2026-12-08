// PriceCharting: lectura de títulos, empate seguro por número y versión, y guardado como precio principal.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/db.js";
import { mergeSales, saleDay } from "../src/ebay.js";
import { pickQueue, saveResult } from "../src/sync/ebay-queue.js";
import { migrate } from "../src/migrate.js";
import { waitlist } from "../src/espera.js";
import { PC_LAST_GAME, gameOfSlug, kindOfName, matchRows, numberKey, onlyPsa9, parseSales, parseTitle, parseUsd, pcCardQueue, pcQueue, saveCardResult, saveSetResult, saveSets, type PcRow } from "../src/pricecharting.js";

test("lee nombre, número y versión del título", () => {
  assert.deepEqual(parseTitle("Roronoa Zoro OP01-001"), { name: "Roronoa Zoro", number: "OP01-001", kind: "normal" });
  assert.deepEqual(parseTitle("Roronoa Zoro [Alternate Art] OP01-001"), { name: "Roronoa Zoro", number: "OP01-001", kind: "alt" });
  assert.equal(parseTitle("Roronoa Zoro [25th Anniversary] OP01-001")?.kind, "other");
  assert.equal(parseTitle("Krillin [Holo] FB10-006")?.kind, "normal");
  assert.equal(parseTitle("Son Goku [Alternate Art Holo] FB10-011")?.kind, "alt");
  assert.deepEqual(parseTitle("Gundam [LR+] #GD01-001"), { name: "Gundam", number: "GD01-001", kind: "other" });
  assert.equal(parseTitle("Gundam #GD01-001")?.number, "GD01-001");
  assert.equal(parseTitle("Booster Box"), null);
});

test("versión de nuestras cartas, juegos por slug y precio en dólares", () => {
  assert.equal(kindOfName("Gundam"), "normal");
  assert.equal(kindOfName("Gundam (Alternate Art 2)"), "alt");
  assert.equal(kindOfName("Luffy (Manga)"), "other");
  assert.equal(kindOfName("Trafalgar Law (Parallel) (Alternate Art)"), "alt");
  assert.equal(kindOfName("Luffy (Parallel) (Manga)"), "other");
  assert.equal(gameOfSlug("one-piece-japanese-romance-dawn"), 1068);
  assert.equal(gameOfSlug("dragon-ball-japanese-fusion-world-raging-roar"), 1080);
  assert.equal(gameOfSlug("dragon-ball-fusion-world-japanese-cross-force"), 1080);
  assert.equal(gameOfSlug("gundam-japanese-newtype-rising"), 1086);
  assert.equal(gameOfSlug("pokemon-japanese-jungle"), 85);
  assert.equal(gameOfSlug("pokemon-korean-jungle"), null);
  assert.equal(gameOfSlug("pokemon-base-set"), 3);
  assert.equal(gameOfSlug("one-piece-romance-dawn"), 68);
  assert.equal(gameOfSlug("dragon-ball-fusion-world-awakened-pulse"), 80);
  assert.equal(numberKey("025/191"), "25");
  assert.equal(numberKey("#4"), "4");
  assert.equal(numberKey("UA01ST/JJK-1-001"), "JJK-1-001");
  assert.equal(numberKey("OP01-001 SR"), "OP01-001");
  assert.equal(parseUsd("$1,234.50"), 1234.5);
  assert.equal(parseUsd("M 98.83"), null);
  assert.equal(parseUsd(""), null);
});

const row = (pcId: number, title: string, price: number | null = 1): PcRow => {
  const p = parseTitle(title)!;
  return { pcId, title, url: `/game/x/${pcId}`, price, ...p, key: p.number };
};
const our = (id: number, name: string, key: string, set_id: number, set_name: string) => ({ id, name, key, set_id, set_name, kind: kindOfName(name) });

test("empata solo lo seguro", () => {
  const rows = [
    row(1, "Zoro OP01-001"), row(2, "Zoro [Alternate Art] OP01-001"), row(3, "Nami OP01-016"),
    row(4, "Nami [Alternate Art] OP01-016"), row(5, "Luffy OP01-024"), row(6, "Luffy [Alternate Art] OP01-024"),
    row(7, "Usopp OP01-004"),
  ];
  const ours = [
    our(10, "Zoro", "OP01-001", 1, "ROMANCE DAWN"), our(11, "Zoro (Alternate Art)", "OP01-001", 1, "ROMANCE DAWN"),
    our(12, "Zoro (Alternate Art 2)", "OP01-001", 9, "Limited Product Card"),
    our(13, "Nami", "OP01-016", 1, "ROMANCE DAWN"), our(14, "Nami", "OP01-016", 2, "PREMIUM BOOSTER"),
    our(15, "Nami (Alternate Art)", "OP01-016", 1, "ROMANCE DAWN"),
    our(16, "Luffy", "OP01-024", 1, "ROMANCE DAWN"), our(17, "Luffy (Alternate Art)", "OP01-024", 1, "ROMANCE DAWN"),
    our(18, "Luffy (Alternate Art 2)", "OP01-024", 1, "ROMANCE DAWN"), our(19, "Usopp", "OP01-004", 1, "ROMANCE DAWN"),
  ];
  const got = matchRows("one-piece-japanese-romance-dawn", rows, ours).map(([r, p]) => [r.pcId, p.id]).sort((a, b) => a[0] - b[0]);
  // Zoro alterna: una sola en ROMANCE DAWN (la 2 es de otro set). Nami normal: se queda la del set principal.
  // Luffy alterna: dos nuestras en el set, no se adivina.
  assert.deepEqual(got, [[1, 10], [2, 11], [3, 13], [4, 15], [5, 16], [7, 19]]);
  // Página de reimpresiones (cartas de varios sets): nada que no diga su nombre de set.
  const mixed = [row(1, "Zoro OP01-001"), row(8, "Kid OP05-074"), row(9, "Law OP02-010")];
  const ours2 = [our(10, "Zoro", "OP01-001", 1, "ROMANCE DAWN"), our(20, "Kid", "OP05-074", 5, "Awakening of the New Era"),
    our(21, "Law", "OP02-010", 2, "Paramount War")];
  assert.deepEqual(matchRows("one-piece-japanese-premium-booster", mixed, ours2), []);
});

const GAME = 1068, SET = 991068, GAME_EN = 68, SET_EN = 990068;
async function cleanup() {
  await pool.query("delete from pc_cards where slug in ('one-piece-japanese-prueba-set', 'one-piece-prueba-en')");
  await pool.query("delete from pc_sets where slug like 'one-piece-japanese-prueba%' or slug in ('one-piece-prueba-en', 'one-piece-zzdemanda-cartas', 'one-piece-zzotro-set')");
  await pool.query("delete from ebay_sales where product_id in (9900690, 9900700, 9900701)");
  await pool.query("delete from pc_cards where product_id in (9900700, 9900701)");
  await pool.query("delete from prices_current where product_id in (9900700, 9900701)");
  await pool.query("delete from price_history where product_id in (9900700, 9900701)");
  await pool.query("delete from products where id in (9900690, 9900700, 9900701)");
  await pool.query("delete from sets where id = 990070");
  await pool.query("delete from sets where id = 990069");
  await pool.query("delete from ebay_sales where product_id in (select id from products where set_id in ($1, $2))", [SET, SET_EN]);
  await pool.query("delete from portfolio_items where product_id in (select id from products where set_id in ($1, $2))", [SET, SET_EN]);
  await pool.query("delete from users where email = 'pc-prueba@example.test'");
  await pool.query("delete from products where set_id = $1", [SET_EN]);
  await pool.query("delete from sets where id = $1", [SET_EN]);
  await pool.query("delete from products where set_id = $1", [SET]);
  await pool.query("delete from sets where id = $1", [SET]);
}
before(async () => {
  await migrate();
  await pool.query("insert into games (id, name, display_name) values ($1, 'One Piece Japan', 'One Piece (Japón)') on conflict do nothing", [GAME]);
  await cleanup();
  await pool.query("insert into sets (id, game_id, name) values ($1, $2, 'Prueba Set')", [SET, GAME]);
  await pool.query(
    `insert into products (id, game_id, set_id, name, number, is_card) values
     (9910681, $1, $2, 'Zoro', 'ZZ99-001', true), (9910682, $1, $2, 'Zoro (Alternate Art)', 'ZZ99-001', true),
     (9910683, $1, $2, 'Nami', 'ZZ99-002', true), (9910684, $1, $2, 'Nami (Alternate Art)', 'ZZ99-002', true),
     (9910685, $1, $2, 'Usopp', 'ZZ99-003', true)`, [GAME, SET]);
  await pool.query("insert into games (id, name, display_name) values ($1, 'One Piece Card Game', 'One Piece') on conflict do nothing", [GAME_EN]);
  await pool.query("insert into sets (id, game_id, name) values ($1, $2, 'Prueba EN')", [SET_EN, GAME_EN]);
  await pool.query(
    `insert into products (id, game_id, set_id, name, number, is_card, main_market) values
     (9900681, $1, $2, 'Luffy', 'ZZ98-001', true, 2), (9900682, $1, $2, 'Shanks', 'ZZ98-002', true, 50),
     (9900683, $1, $2, 'Buggy', 'ZZ98-003', true, 1)`, [GAME_EN, SET_EN]);
  await pool.query("insert into prices_current (product_id, sub_type, source, market) values (9910681, 'Normal', 'ebay', 3)");
  await pool.query("update products set main_sub_type = 'Normal', main_market = 3 where id = 9910681");
});
after(async () => { await cleanup(); await pool.end(); });

test("guarda PriceCharting como base y conserva el candidato de eBay", async () => {
  await saveSets(["/console/one-piece-japanese-prueba-set", "/console/pokemon-korean-jungle", "/console/one-piece-prueba-en"]);
  const res = await saveSetResult("one-piece-japanese-prueba-set", {
    rows: [
      [501, "Zoro ZZ99-001", "$5.50", "/game/one-piece-japanese-prueba-set/zoro-zz99-001"],
      [502, "Zoro [Alternate Art] ZZ99-001", "$40.00", "/game/one-piece-japanese-prueba-set/zoro-alternate-art-zz99-001"],
      [503, "Zoro [Manga] ZZ99-001", "$900.00", "/game/one-piece-japanese-prueba-set/zoro-manga-zz99-001"],
      // Normal con alternas y sin referencia: US$80 es precio de alterna, no se usa. Sin alternas sí.
      [504, "Nami ZZ99-002", "$80.00", "/game/one-piece-japanese-prueba-set/nami-zz99-002"],
      [505, "Usopp ZZ99-003", "$80.00", "/game/one-piece-japanese-prueba-set/usopp-zz99-003"],
    ],
  });
  assert.deepEqual(res, { status: "ok", rows: 5, matched: 4, priced: 3, capped: 1 });
  const { rows } = await pool.query("select id, main_market::float8 as m from products where set_id = $1 order by id", [SET]);
  assert.deepEqual(rows, [{ id: 9910681, m: 5.5 }, { id: 9910682, m: 40 }, { id: 9910683, m: null }, { id: 9910684, m: null }, { id: 9910685, m: 80 }]);
  const ebay = await pool.query("select 1 from prices_current where product_id = 9910681 and source = 'ebay'");
  assert.equal(ebay.rowCount, 1);
  const sets = await pool.query("select slug from pc_sets where slug like 'pokemon-korean-%'");
  assert.equal(sets.rowCount, 0);
});

test("ventas de la página de una carta y PSA 9 sin otras casas", () => {
  const sales = parseSales([
    { date: "2026-11-01", title: "Luffy PSA 9", price: "$10.00" },
    { date: "2026-11-20", title: "Luffy BGS 9", price: "$8.00" },
    { date: "2026-11-10", title: "Luffy PSA 9 auto", price: 30 },
    { date: "x", title: "Luffy PSA 9.5", price: "$1" },
    { title: "nada", price: "gratis" },
  ]);
  assert.deepEqual(sales.map((x) => x.price), [8, 30, 10, 1]);
  assert.deepEqual(onlyPsa9(sales).map((x) => x.price), [10]);
});

test("sets en inglés: solo empate (precio suelto sigue de TCGplayer); cartas por PSA en orden de demanda", async () => {
  const res = await saveSetResult("one-piece-prueba-en", {
    rows: [
      [601, "Luffy ZZ98-001", "$9.00", "/game/one-piece-prueba-en/luffy-zz98-001"],
      [602, "Shanks ZZ98-002", "$60.00", "/game/one-piece-prueba-en/shanks-zz98-002"],
      [603, "Buggy ZZ98-003", "$1.00", "/game/one-piece-prueba-en/buggy-zz98-003"],
    ],
  });
  assert.equal(res.matched, 3);
  assert.equal(res.priced, 0);
  const pc = await pool.query("select 1 from prices_current where product_id between 9900681 and 9900683 and source = 'pricecharting'");
  assert.equal(pc.rowCount, 0);

  // Buggy está en un portafolio y a Luffy lo abrió alguien: van antes que Shanks aunque valga más.
  const { rows: u } = await pool.query(
    "insert into users (email, password_hash) values ('pc-prueba@example.test', 'x') on conflict ((lower(email))) do update set name = null returning id");
  const { rows: pf } = await pool.query("insert into portfolios (user_id, name) values ($1, 'Prueba PC') on conflict ((user_id), lower(name)) do update set name = 'Prueba PC' returning id", [u[0].id]);
  await pool.query("insert into portfolio_items (user_id, product_id, sub_type, quantity, portfolio_id) values ($1, 9900683, 'Normal', 1, $2)", [u[0].id, pf[0].id]);
  await pool.query("insert into ebay_sales (product_id, lang, grade, priority) values (9900681, 'en', 'psa10', 1) on conflict (product_id, lang, grade) do update set priority = 1, requested_at = now()");
  const q = (await pcCardQueue(300)).filter((c) => c.product_id >= 9900681 && c.product_id <= 9900683).map((c) => c.product_id);
  assert.deepEqual(q, [9900683, 9900681, 9900682]);

  const r = await saveCardResult({
    pcId: 601, psa10: "$120.00",
    psa10Sales: [{ date: "2026-11-02", title: "Luffy PSA 10", price: "$110.00" }, { date: "2026-11-05", title: "Luffy PSA 10", price: "$130.00" }],
    psa9Sales: [{ date: "2026-11-01", title: "Luffy PSA 9", price: "$40" }, { date: "2026-11-03", title: "Luffy CGC 9", price: "$20" },
      { date: "2026-11-04", title: "Luffy PSA 9", price: "$50" }],
  });
  assert.deepEqual(r, { status: "ok", priced: 2, lang: "en", psa10: 120, psa9: 45 });
  const { rows: p } = await pool.query(
    "select sub_type, market::float8 as m from prices_current where product_id = 9900681 and source = 'pricecharting' order by sub_type");
  assert.deepEqual(p, [{ sub_type: "PSA 10", m: 120 }, { sub_type: "PSA 9", m: 45 }]);
  const { rows: e } = await pool.query("select grade, query, jsonb_array_length(sales) as n from ebay_sales where product_id = 9900681 order by grade");
  assert.deepEqual(e, [{ grade: "psa10", query: "pricecharting", n: 2 }, { grade: "psa9", query: "pricecharting", n: 2 }]);
  // Luego corre eBay: sus ventas se juntan con las de PriceCharting y el precio sale de las 3 más recientes.
  await saveResult({ product_id: 9900681, lang: "en", grade: "psa10", query: "luffy psa 10" },
    { sales: [{ price: 150, date: "Nov 20, 2026", title: "Luffy ZZ98-001 PSA 10" }, { price: 130, date: "Nov 5, 2026", title: "Luffy ZZ98-001 PSA 10" }] });
  const { rows: after } = await pool.query(
    "select source, market::float8 as m from prices_current where product_id = 9900681 and sub_type = 'PSA 10'");
  assert.deepEqual(after, [{ source: "ebay", m: 130 }, { source: "pricecharting", m: 110 }]);
  const { rows: merged } = await pool.query("select sales from ebay_sales where product_id = 9900681 and grade = 'psa10'");
  assert.deepEqual(merged[0].sales.map((x: { price: number }) => x.price), [150, 130, 110]);
  // Ya leída: sale de la fila.
  const again = (await pcCardQueue(300)).map((c) => c.product_id);
  assert.ok(!again.includes(9900681));

  // Shanks: la página trae PSA 10 pero en "Grade 9" solo hay CGC. Los dos grados quedan buscados con esa misma
  // página, así eBay no vuelve a pedir su PSA 9 (ya estaba en su fila sin buscar).
  await pool.query("insert into ebay_sales (product_id, lang, grade, priority) values (9900682, 'en', 'psa9', 3) on conflict do nothing");
  const r2 = await saveCardResult({
    pcId: 602, psa10: "$300.00", psa10Sales: [{ date: "2026-11-02", title: "Shanks PSA 10", price: "$300" }],
    psa9Sales: [{ date: "2026-11-01", title: "Shanks CGC 9", price: "$80" }],
  });
  assert.deepEqual(r2, { status: "ok", priced: 1, lang: "en", psa10: 300, psa9: null });
  const { rows: e2 } = await pool.query(
    "select grade, status, fetched_at is not null as done from ebay_sales where product_id = 9900682 and grade <> '' order by grade");
  assert.deepEqual(e2, [{ grade: "psa10", status: "ok", done: true }, { grade: "psa9", status: "none", done: true }]);
  const ebayQ = (await pickQueue(500)).filter((x) => x.product_id === 9900682 && x.grade !== "");
  assert.deepEqual(ebayQ, []);
});

test("PriceCharting no borra las semanas pasadas de eBay y no relee PSA que eBay ya trajo", async () => {
  await pool.query("insert into sets (id, game_id, name) values (990070, $1, 'Zzhistoria')", [GAME_EN]);
  await pool.query("insert into products (id, game_id, set_id, name, number, is_card) values (9900700, $1, 990070, 'Zoro', 'ZZ96-001', true), (9900701, $1, 990070, 'Nami', 'ZZ96-002', true)", [GAME_EN]);
  await pool.query(
    `insert into pc_cards (pc_id, product_id, slug, url, title, updated_at) values
       (700, 9900700, 'one-piece-zzhistoria', '/game/x/zoro', 'Zoro ZZ96-001', now()),
       (701, 9900701, 'one-piece-zzhistoria', '/game/x/nami', 'Nami ZZ96-002', now())`);
  // eBay ya dejó dos semanas de PSA 10 de Zoro (una pasada y la actual).
  await pool.query(
    `insert into price_history (product_id, sub_type, source, week, market) values
       (9900700, 'PSA 10', 'ebay', date_trunc('week', current_date)::date - 7, 90),
       (9900700, 'PSA 10', 'ebay', date_trunc('week', current_date)::date, 95)`);
  await saveCardResult({ pcId: 700, psa10: "$100.00", psa10Sales: [{ date: "2026-11-02", title: "Zoro PSA 10", price: "$100" }], psa9Sales: [] });
  const { rows: h } = await pool.query(
    "select source, market::float8 as m from price_history where product_id = 9900700 and sub_type = 'PSA 10' order by week, source");
  // La semana pasada de eBay se queda; esta semana queda solo la de la corrida más reciente (PriceCharting).
  assert.deepEqual(h, [{ source: "ebay", m: 90 }, { source: "pricecharting", m: 100 }]);

  // Nami: eBay ya buscó PSA 10 y PSA 9 hace 3 días. Por popularidad no se vuelve a leer en PriceCharting...
  await pool.query(
    `insert into ebay_sales (product_id, lang, grade, priority, status, query, sales, fetched_at) values
       (9900701, 'en', 'psa10', 2, 'ok', 'nami psa 10', '[]', now() - interval '3 days'),
       (9900701, 'en', 'psa9', 3, 'none', 'nami psa 9', '[]', now() - interval '3 days')`);
  let q = (await pcCardQueue(1000)).map((c) => c.product_id);
  assert.ok(!q.includes(9900701));
  // ...pero si eBay solo trajo un grado, sí.
  await pool.query("delete from ebay_sales where product_id = 9900701 and grade = 'psa9'");
  q = (await pcCardQueue(1000)).map((c) => c.product_id);
  assert.ok(q.includes(9900701));
});

test("sets con cartas pedidas van primero y la lista de espera dice qué les falta", async () => {
  await pool.query("insert into sets (id, game_id, name) values (990069, $1, 'Zzdemanda Cartas')", [GAME_EN]);
  await pool.query("insert into products (id, game_id, set_id, name, number, is_card) values (9900690, $1, 990069, 'Kid', 'ZZ97-001', true)", [GAME_EN]);
  await saveSets(["/console/one-piece-zzotro-set", "/console/one-piece-zzdemanda-cartas"]);
  // Nadie la pidió: el set va en su orden normal, como set nuevo y solo para empatar (inglés, sin precio suelto).
  let q = await pcQueue(300);
  assert.deepEqual(q.info["one-piece-zzdemanda-cartas"], { game: "One Piece Card Game", lang: "en", price: false, why: "nuevo" });
  // Alguien abrió la ficha de Kid: su set (por nombre, aún no leído) sube al principio.
  await pool.query("insert into ebay_sales (product_id, lang, grade, priority) values (9900690, 'en', 'psa10', 1)");
  q = await pcQueue(300);
  assert.equal(q.sets[0], "one-piece-zzdemanda-cartas");
  assert.deepEqual(q.info["one-piece-zzdemanda-cartas"], { game: "One Piece Card Game", lang: "en", price: false, why: "demanda", demand: 1 });
  assert.equal(q.info["one-piece-zzotro-set"].why, "nuevo");
  const w = await waitlist();
  const kid = w.cards.find((c) => c.product_id === 9900690);
  assert.equal(kid?.why, "abierta");
  assert.equal(kid?.pc, "sin-set");
  assert.deepEqual(kid?.ebay, ["psa10"]);
  assert.equal(w.pcSets.next[0].slug, "one-piece-zzdemanda-cartas");
  // Ya leído (aunque Kid no empatara): no se vuelve a pedir por demanda.
  await saveSetResult("one-piece-zzdemanda-cartas", { rows: [] });
  q = await pcQueue(300);
  assert.ok(!q.sets.includes("one-piece-zzdemanda-cartas"));
});

test("fechas de venta y ventas juntas sin repetir", () => {
  assert.equal(saleDay("Dec 3, 2025"), "2025-12-03");
  assert.equal(saleDay("3 dic 2025"), "2025-12-03");
  assert.equal(saleDay("2025-11-24"), "2025-11-24");
  const m = mergeSales([{ price: 10, date: "Dec 3, 2025", title: "a" }],
    [{ price: 10.2, date: "2025-12-03", title: "b", src: "pc" }, { price: 5, date: "2025-12-05", title: "c", src: "pc" }]);
  assert.deepEqual(m.map((x) => x.price), [5, 10]);
});

test("Pokémon Japón al final: su precio suelto viene de TCGplayer", () => {
  assert.equal(PC_LAST_GAME, 85);
});
