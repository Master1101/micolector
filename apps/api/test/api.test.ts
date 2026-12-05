// Prueba de la API contra Postgres real (DATABASE_URL). Usa ids altos de prueba y los borra al final.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/db.js";
import { migrate } from "../src/migrate.js";
import { buildApp } from "../src/app.js";
import { refreshMainPrices } from "../src/sync/derived.js";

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
       (990002, $1, $2, 'Zorrulón Booster', 'Zorrulon Booster', null, null, false),
       (990003, $1, $2, 'Pato Raro', 'Pato Raro', '002/010', 'Common', true)`,
    [GAME, SET],
  );
  await pool.query(
    `insert into prices_current (product_id, sub_type, low, market) values
       (990001, 'Normal', 1.50, 2.00), (990001, 'Holofoil', 9.00, 12.50), (990002, 'Normal', 90, 100)`,
  );
  // Pato Raro subió de 5 a 8 (+60%); Zorrulón Normal bajó de 4 a 2 (-50%).
  await pool.query(`insert into prices_current (product_id, sub_type, low, market, market_prev) values (990003, 'Normal', 7, 8, 5)`);
  await pool.query(`update prices_current set market_prev = 4 where product_id = 990001 and sub_type = 'Normal'`);
  await refreshMainPrices();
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

test("sin texto explora el juego, ordenado por precio", async () => {
  const ids = (r: { id: number }[]) => r.map((x) => x.id);
  const desc = (await app.inject(`/search?q=z&game=${GAME}`)).json().results;
  assert.deepEqual(ids(desc), [990002, 990003, 990001]);
  const asc = (await app.inject(`/search?game=${GAME}&sort=price_asc`)).json().results;
  assert.deepEqual(ids(asc), [990001, 990003, 990002]);
});

test("ordenar por cambio de precio", async () => {
  // Por defecto ignora cartas de menos de US$5 (Zorrulón vale 2).
  const def = (await app.inject(`/search?game=${GAME}&sort=change_desc`)).json().results;
  assert.deepEqual(def.map((r: { id: number }) => r.id), [990003]);
  const up = (await app.inject(`/search?game=${GAME}&sort=change_desc&min=0`)).json().results;
  assert.deepEqual(up.map((r: { id: number }) => r.id), [990003, 990001]);
  assert.equal(up[0].change_pct, 60);
  const down = (await app.inject(`/search?game=${GAME}&sort=change_asc&min=0`)).json().results;
  assert.equal(down[0].id, 990001);
  assert.equal(down[0].change_pct, -50);
});

test("subidas ignoran saltos de una sola venta (market arriba del precio alto)", async () => {
  // Como un Cubone 1st Edition: pasó de 7 a 39, pero los listados van de 26 a 35.
  await pool.query(
    `insert into products (id, game_id, set_id, name, clean_name, number, rarity, is_card)
     values (990004, $1, $2, 'Hueso Solitario', 'Hueso Solitario', '003/010', 'Common', true)`,
    [GAME, SET],
  );
  await pool.query(
    `insert into prices_current (product_id, sub_type, low, mid, high, market, market_prev)
     values (990004, '1st Edition', 26, 29, 35, 39, 7)`,
  );
  await refreshMainPrices();
  try {
    const up = (await app.inject(`/search?game=${GAME}&sort=change_desc&min=0`)).json().results;
    assert.ok(!up.some((r: { id: number }) => r.id === 990004));
    // Sigue apareciendo al buscarla por nombre.
    const byName = (await app.inject(`/search?q=hueso&game=${GAME}`)).json().results;
    assert.equal(byName[0].id, 990004);
  } finally {
    await pool.query("delete from products where id = 990004");
  }
});

test("filtros de rareza, variante y precio", async () => {
  const get = async (qs: string) => (await app.inject(`/search?game=${GAME}&${qs}`)).json().results.map((r: { id: number }) => r.id);
  assert.deepEqual(await get("rarity=Common"), [990003]);
  assert.deepEqual(await get("variant=Holofoil"), [990001]);
  assert.deepEqual(await get("min=5&max=50"), [990003]);
  assert.deepEqual(await get("q=zorrulon&sort=price_desc"), [990002, 990001]);
  assert.equal((await app.inject("/search?sort=nope")).statusCode, 400);
});

test("opciones de filtro del juego", async () => {
  const f = (await app.inject(`/filters?game=${GAME}`)).json();
  assert.deepEqual(f.rarities.map((r: { value: string }) => r.value).sort(), ["Common", "Rare"]);
  assert.equal(f.sets[0].name, "Set Prueba");
  assert.ok(f.variants.some((v: { value: string }) => v.value === "Holofoil"));
});

test("ficha de carta trae precios e historial", async () => {
  const card = (await app.inject("/cards/990001")).json();
  assert.equal(card.name, "Zorrulón Ñandú");
  assert.equal(card.game_name, "Juego de prueba");
  assert.equal(card.prices.length, 2);
  assert.equal(card.prices[0].sub_type, "Holofoil");
  assert.equal(card.history.length, 2);
});

test("sin ventas usa el precio listado y lo marca; una venta de eBay le gana", async () => {
  await pool.query(
    `insert into products (id, game_id, set_id, name, clean_name, number, rarity, is_card) values
       (990010, $1, $2, 'Carta Nueva', 'Carta Nueva', '009/010', 'Rare', true),
       (990011, $1, $2, 'Carta Japo', 'Carta Japo', '010/010', 'Rare', true)`,
    [GAME, SET],
  );
  await pool.query(
    `insert into prices_current (product_id, sub_type, source, low, market) values
       (990010, 'Normal', 'tcgplayer', 3.25, null), (990011, 'Normal', 'tcgplayer', 4, null), (990011, 'Normal', 'ebay', null, 6)`,
  );
  await pool.query("update products set main_market = 6, main_sub_type = 'Normal' where id = 990011");
  try {
    await refreshMainPrices();
    const { rows } = await pool.query("select id, main_market, main_listed from products where id in (990010, 990011) order by id");
    assert.deepEqual(rows, [{ id: 990010, main_market: 3.25, main_listed: true }, { id: 990011, main_market: 6, main_listed: false }]);
    const { results } = (await app.inject(`/search?q=carta%20nueva&game=${GAME}`)).json();
    assert.equal(results[0].id, 990010);
    assert.equal(results[0].market, 3.25);
    assert.equal(results[0].listed, true);
  } finally {
    await pool.query("delete from products where id in (990010, 990011)");
  }
});

test("ficha inexistente da 404", async () => {
  assert.equal((await app.inject("/cards/123456789")).statusCode, 404);
  assert.equal((await app.inject("/cards/abc")).statusCode, 400);
});

test("buscar sets por nombre sin acentos y ver su ficha", async () => {
  const hits = (await app.inject("/sets?q=prúeba")).json().sets;
  assert.ok(hits.some((x: { id: number }) => x.id === SET));
  assert.deepEqual((await app.inject("/sets?q=a")).json().sets, []);
  const set = (await app.inject(`/sets/${SET}`)).json();
  assert.equal(set.name, "Set Prueba");
  assert.equal(set.game_name, "Juego de prueba");
  assert.equal(set.products, 3);
  assert.equal(set.cards, 2);
  assert.equal((await app.inject("/sets/123456789")).statusCode, 404);
});

test("dentro de un set: ordenar por número y opciones de filtro del set", async () => {
  const r = (await app.inject(`/search?set=${SET}&sort=number&cards=1`)).json().results;
  assert.deepEqual(r.map((x: { number: string | null }) => x.number), ["001/010", "002/010"]);
  const byName = (await app.inject(`/search?set=${SET}&q=pato`)).json().results;
  assert.deepEqual(byName.map((x: { id: number }) => x.id), [990003]);
  const byNumber = (await app.inject(`/search?set=${SET}&q=002`)).json().results;
  assert.deepEqual(byNumber.map((x: { id: number }) => x.id), [990003]);
  const f = (await app.inject(`/filters?game=${GAME}&set=${SET}`)).json();
  assert.deepEqual(f.rarities.map((x: { value: string }) => x.value).sort(), ["Common", "Rare"]);
});

test("eBay: pide la carta por idioma y rechaza japonés en juegos sin versión japonesa", async () => {
  const en = await app.inject("/cards/990001/ebay");
  assert.equal(en.statusCode, 200);
  assert.equal(en.json().lang, "en");
  assert.equal(en.json().status, "pending");
  assert.equal((await app.inject("/cards/990001/ebay?lang=jp")).statusCode, 404);
  assert.equal((await app.inject("/cards/999999999/ebay")).statusCode, 404);
});

test("sets de un juego con su imagen: prefiere el sobre o caja sellada", async () => {
  await pool.query(`update products set image_url = 'https://img/' || id || '.jpg' where id in (990001, 990002)`);
  const { sets } = (await app.inject(`/games/${GAME}/sets`)).json();
  assert.equal(sets.length, 1);
  assert.equal(sets[0].name, "Set Prueba");
  assert.equal(sets[0].products, 3);
  assert.equal(sets[0].cards, 2);
  assert.equal(sets[0].image_url, "https://img/990002.jpg");
  const game = (await app.inject("/games")).json().games.find((g: { id: number }) => g.id === GAME);
  assert.equal(game.sets, 1);
  assert.deepEqual(game.images, ["https://img/990001.jpg"]);
  assert.equal((await app.inject("/games/x/sets")).statusCode, 400);
  // El proxy de fotos solo acepta los hosts de la lista.
  assert.equal((await app.inject("/img?u=" + encodeURIComponent("https://evil.test/x.png"))).statusCode, 400);
  assert.equal((await app.inject("/img?u=nada")).statusCode, 400);
});
