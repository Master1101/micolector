// Relleno de la fila de eBay: primero PSA 10 de todos los juegos, luego PSA 9, al final sueltas.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/db.js";
import { migrate } from "../src/migrate.js";
import { fillByPopularity } from "../src/sync/ebay-queue.js";

const SET_A = 990950, SET_B = 990951;
async function cleanup() {
  await pool.query("delete from products where set_id in ($1, $2)", [SET_A, SET_B]);
  await pool.query("delete from sets where id in ($1, $2)", [SET_A, SET_B]);
}
before(async () => {
  await migrate();
  await pool.query("insert into games (id, name, display_name) values (3, 'Pokemon', 'Pokémon'), (68, 'One Piece Card Game', 'One Piece') on conflict do nothing");
  await cleanup();
  await pool.query("insert into sets (id, game_id, name) values ($1, 3, 'Relleno A'), ($2, 68, 'Relleno B')", [SET_A, SET_B]);
  await pool.query(
    `insert into products (id, game_id, set_id, name, number, is_card, main_market) values
     (9909501, 3, $1, 'A1', 'R-1', true, 50), (9909502, 3, $1, 'A2', 'R-2', true, 40), (9909503, 3, $1, 'A3', 'R-3', true, 1),
     (9909511, 68, $2, 'B1', 'R-1', true, 30), (9909512, 68, $2, 'B2', 'R-2', true, 20)`,
    [SET_A, SET_B],
  );
});
after(async () => { await cleanup(); await pool.end(); });

test("relleno: PSA 10 de todos los juegos antes que PSA 9; sueltas al final; PSA solo desde US$5", async () => {
  await fillByPopularity(100000);
  const { rows } = await pool.query<{ product_id: number; grade: string; priority: number }>(
    "select product_id, grade, priority from ebay_sales where product_id between 9909501 and 9909512 order by product_id, grade");
  const of = (g: string) => rows.filter((r) => r.grade === g);
  // Los dos juegos tienen su PSA 10 (no se lo acaba uno solo), y la barata (US$1) no entra en PSA.
  assert.deepEqual(of("psa10").map((r) => r.product_id), [9909501, 9909502, 9909511, 9909512]);
  assert.deepEqual(of("psa9").map((r) => r.product_id), [9909501, 9909502, 9909511, 9909512]);
  assert.equal(of("").length, 5);
  // La fila va por prioridad: PSA 10 (2), PSA 9 (3), sueltas (4).
  assert.ok(of("psa10").every((r) => r.priority === 2));
  assert.ok(of("psa9").every((r) => r.priority === 3));
  assert.ok(of("").every((r) => r.priority === 4));
});
