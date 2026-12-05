// PriceCharting: lectura de títulos, empate seguro por número y versión, y guardado como precio principal.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/db.js";
import { migrate } from "../src/migrate.js";
import { gameOfSlug, kindOfName, matchRows, parseTitle, parseUsd, saveSetResult, saveSets, type PcRow } from "../src/pricecharting.js";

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
  assert.equal(gameOfSlug("pokemon-japanese-jungle"), null);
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

const GAME = 1068, SET = 991068;
async function cleanup() {
  await pool.query("delete from pc_cards where slug = 'one-piece-japanese-prueba-set'");
  await pool.query("delete from pc_sets where slug like 'one-piece-japanese-prueba%'");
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
  await pool.query("insert into prices_current (product_id, sub_type, source, market) values (9910681, 'Normal', 'ebay', 3)");
  await pool.query("update products set main_sub_type = 'Normal', main_market = 3 where id = 9910681");
});
after(async () => { await cleanup(); await pool.end(); });

test("guarda el precio de PriceCharting como precio principal y quita el Normal de eBay", async () => {
  await saveSets(["/console/one-piece-japanese-prueba-set", "/console/pokemon-japanese-jungle"]);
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
  assert.equal(ebay.rowCount, 0);
  const sets = await pool.query("select slug from pc_sets where slug like 'pokemon-%'");
  assert.equal(sets.rowCount, 0);
});
