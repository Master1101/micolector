// Prueba de la API contra Postgres real (DATABASE_URL). Usa ids altos de prueba y los borra al final.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/db.js";
import { migrate } from "../src/migrate.js";
import { buildApp } from "../src/app.js";

process.env.NODE_ENV = "test";
const GAME = 990001, SET = 990001;
let app: Awaited<ReturnType<typeof buildApp>>;

async function cleanup() {
  await pool.query("delete from products where game_id = $1", [GAME]);
  await pool.query("delete from sets where id = $1", [SET]);
  await pool.query("delete from games where id = $1", [GAME]);
}

before(async () => {
  await migrate();
  await cleanup();
  await pool.query("insert into games (id, name, display_name, enabled) values ($1, 'Test', 'Juego de prueba', true)", [GAME]);
  await pool.query("insert into sets (id, game_id, name) values ($1, $2, 'Set Prueba')", [SET, GAME]);
  await pool.query(
    `insert into products (id, game_id, set_id, name, clean_name, number, rarity, is_card) values
       (990001, $1, $2, 'Zorrulón Ñandú', 'Zorrulon Nandu', '001/010', 'Rare', true),
       (990002, $1, $2, 'Zorrulón Booster', 'Zorrulon Booster', null, null, false)`,
    [GAME, SET],
  );
  await pool.query(
    `insert into prices_current (product_id, sub_type, low, market) values
       (990001, 'Normal', 1.50, 2.00), (990001, 'Holofoil', 9.00, 12.50)`,
  );
  await pool.query(
    `insert into price_history (product_id, sub_type, week, market) values
       (990001, 'Holofoil', current_date - 7, 11.00), (990001, 'Holofoil', current_date, 12.50)`,
  );
  app = await buildApp();
});

after(async () => {
  await cleanup();
  await app.close();
  await pool.end();
});

test("búsqueda ignora acentos y prioriza cartas", async () => {
  const res = await app.inject(`/search?q=zorrulon%20nandu&game=${GAME}`);
  assert.equal(res.statusCode, 200);
  const { results } = res.json();
  assert.equal(results.length, 1);
  assert.equal(results[0].id, 990001);
  assert.equal(results[0].set_name, "Set Prueba");
  // Precio principal: prefiere la variante Normal con precio de mercado.
  assert.equal(results[0].sub_type, "Normal");
  assert.equal(results[0].market, 2);
});

test("búsqueda solo cartas filtra sellado", async () => {
  const all = (await app.inject(`/search?q=zorrulón&game=${GAME}`)).json().results;
  const cards = (await app.inject(`/search?q=zorrulón&game=${GAME}&cards=1`)).json().results;
  assert.equal(all.length, 2);
  assert.equal(cards.length, 1);
});

test("búsqueda corta regresa vacío", async () => {
  assert.deepEqual((await app.inject("/search?q=z")).json(), { results: [] });
});

test("ficha de carta trae precios e historial", async () => {
  const card = (await app.inject("/cards/990001")).json();
  assert.equal(card.name, "Zorrulón Ñandú");
  assert.equal(card.game_name, "Juego de prueba");
  assert.equal(card.prices.length, 2);
  assert.equal(card.prices[0].sub_type, "Holofoil");
  assert.equal(card.history.length, 2);
});

test("ficha inexistente da 404", async () => {
  assert.equal((await app.inject("/cards/123456789")).statusCode, 404);
  assert.equal((await app.inject("/cards/abc")).statusCode, 400);
});
