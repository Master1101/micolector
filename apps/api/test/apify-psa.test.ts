// Ventas PSA de un dataset de Apify: empate con nuestras cartas y guardado como las de la extensión de eBay.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/db.js";
import { migrate } from "../src/migrate.js";
import { getGraded } from "../src/ebay.js";
import { gradeFromTitle, gradeOfSale, normalizeTitle, importApify, looseKeysIn, numKey, numbersIn, photoOf, pickProduct, type Candidate } from "../src/sync/apify-psa.js";
import { looksLikeLabel } from "../src/sync/psa-label.js";

const SET = 990950, SET2 = 990951, BASE = 990950, ALT = 990951, SUPER = 990952, TP = 990953, OTHER = 990954;

async function cleanup() {
  await pool.query("delete from products where set_id = any($1::int[])", [[SET, SET2]]);
  await pool.query("delete from sets where id = any($1::int[])", [[SET, SET2]]);
}
before(async () => {
  await migrate();
  await cleanup();
  await pool.query("insert into sets (id, game_id, name, published_on) values ($1, 80, 'FB99: Prueba', '2099-01-01'), ($2, 80, 'Tournament Pack 99', '2099-02-01')", [SET, SET2]);
  await pool.query(
    `insert into products (id, game_id, set_id, name, number, rarity, is_card) values
     ($1, 80, $6, 'Gogeta', 'FB99-122', 'SCR', true),
     ($2, 80, $6, 'Gogeta (Alternate Art)', 'FB99-122', 'SCR', true),
     ($3, 80, $6, 'Gogeta (Super Alternate Art)', 'FB99-122', 'SCR', true),
     ($4, 80, $7, 'Gogeta - FB99-122 (Tournament Pack 99)', 'FB99-122', 'SCR', true),
     ($5, 80, $6, 'Vegeta', 'FB99-001', 'R', true)`,
    [BASE, ALT, SUPER, TP, OTHER, SET, SET2],
  );
});
after(async () => { await cleanup(); await pool.end(); });

test("número y grado salen del título", () => {
  assert.deepEqual(numbersIn("PSA 10 #FB99-122 Gogeta Alt Art"), ["FB99-122"]);
  assert.deepEqual(numbersIn("Son Goku FS11-07 PSA 10"), ["FS11-07"]);
  assert.deepEqual(numbersIn("Charizard 4/102 PSA 9"), ["4/102"]);
  assert.deepEqual(numbersIn("Gogeta PSA 10 Gem Mint"), []);
  assert.equal(gradeFromTitle("Gogeta PSA 10 Gem Mint"), "psa10");
  assert.equal(gradeFromTitle("Gogeta PSA GEM MINT 10"), "psa10");
  assert.equal(gradeFromTitle("Gogeta PSA 9"), "psa9");
  assert.equal(gradeFromTitle("Gogeta BGS 10 like PSA 10"), null);
  assert.equal(gradeFromTitle("Gogeta raw"), null);
});

test("elige la versión: normal, alterna, super alterna y promo; no adivina", () => {
  const c = (id: number, name: string, set = "FB99: Prueba"): Candidate => ({ id, game_id: 80, name, number: "FB99-122", set_name: set });
  const all = [c(BASE, "Gogeta"), c(ALT, "Gogeta (Alternate Art)"), c(SUPER, "Gogeta (Super Alternate Art)"), c(TP, "Gogeta - FB99-122 (Tournament Pack 99)", "Tournament Pack 99")];
  const pick = (t: string) => pickProduct(t, "en", "psa10", all)?.id ?? null;
  assert.equal(pick("Gogeta FB99-122 SCR PSA 10"), BASE);
  assert.equal(pick("Dragon Ball Super Gogeta FB99-122 Alt Art PSA 10"), ALT);
  assert.equal(pick("Gogeta FB99-122 Super Alt Art PSA 10"), SUPER);
  assert.equal(pick("Gogeta FB99-122 Tournament Pack Winner PSA 10"), TP);
  assert.equal(pick("Vegeta FB99-122 PSA 10"), null); // el nombre no coincide
  assert.equal(pick("Gogeta FB99-122 PSA 10 Japanese"), null); // en inglés no entran japonesas
  assert.equal(pick("Gogeta FB99-122 PSA 9"), null); // otro grado
});

test("guarda las ventas por carta y grado, y el precio PSA 10 sale en la ficha", async () => {
  const items = [
    { title: "Gogeta FB99-122 Alt Art PSA 10", soldPrice: "100.00", soldCurrency: "USD", endedAt: "2026-12-01", itemId: "1", keyword: "dragon ball fusion world psa 10" },
    { title: "Gogeta FB99-122 Alternate Art PSA 10", soldPrice: "120.00", soldCurrency: "USD", endedAt: "2026-12-03", itemId: "2", keyword: "dragon ball fusion world psa 10" },
    { title: "Gogeta FB99-122 Alternate Art PSA 10", soldPrice: "120.00", soldCurrency: "USD", endedAt: "2026-12-03", itemId: "2", keyword: "dragon ball fusion world psa 10" }, // repetida
    { title: "Gogeta FB99-122 AA PSA 10", soldPrice: "90.00", soldCurrency: "USD", endedAt: "2026-11-20", itemId: "3", keyword: "dragon ball fusion world psa 10" },
    { title: "Gogeta Alt Art PSA 10", soldPrice: "500", soldCurrency: "USD", endedAt: "2026-12-02", itemId: "4", keyword: "dragon ball fusion world psa 10" }, // sin número
    { title: "Gogeta FB99-122 Alt Art PSA 10", soldPrice: "80", soldCurrency: "EUR", endedAt: "2026-12-02", itemId: "5", keyword: "dragon ball fusion world psa 10" }, // otra moneda
    { title: "<script>x</script>", soldPrice: "abc", itemId: "6" },
  ];
  const dry = await importApify(items, { dryRun: true });
  assert.equal(dry.written, 0);
  assert.equal(dry.matched, 3);
  assert.equal(dry.noNumber, 1);
  const stats = await importApify(items, { label: "prueba" });
  assert.equal(stats.cards, 1);
  assert.equal(stats.written, 1);
  // Volver a cargar el mismo dataset reemplaza lo de Apify (no se salta por "más nuevo").
  const again = await importApify(items, { label: "prueba" });
  assert.equal(again.written, 1);
  assert.equal(again.skippedNewer, 0);
  const g = await getGraded(ALT);
  const psa10 = g!.grades.find((x) => x.grade === "psa10")!;
  assert.equal(psa10.status, "ok");
  assert.equal(psa10.avg, 100); // mediana de 120, 100, 90 (más recientes primero)
  assert.equal(psa10.sales[0].price, 120);
  assert.equal(psa10.sales[0].date, "Dec 3, 2026");
  const price = await pool.query("select market::float8 as m from prices_current where product_id = $1 and sub_type = 'PSA 10' and source = 'ebay'", [ALT]);
  assert.equal(price.rows[0].m, 100);
});

test("sin número en el título: lee la etiqueta PSA de la foto", async () => {
  assert.equal(photoOf({ fullResThumbnailUrl: "https://i.ebayimg.com/images/g/x/s-l1600.jpg" } as never), "https://i.ebayimg.com/images/g/x/s-l1600.jpg");
  assert.equal(photoOf({ fullResThumbnailUrl: "https://example.com/a.jpg" } as never), null);
  assert.ok(looksLikeLabel(["2025DBSFWSB01", "#SB01-023", "SON GOKU", "GEM MT", "10", "ALTERNATE ART", "168343348"]));
  assert.ok(!looksLikeLabel(["Son Goku", "Saiyan", "20000"]));
  const items = [
    { title: "2026 DRAGON BALL SUPER CARD GAME FUSION WORLD PRUEBA GOGETA PSA 10", soldPrice: "70", soldCurrency: "USD", endedAt: "2026-12-02", itemId: "p1", keyword: "dragon ball fusion world psa 10", fullResThumbnailUrl: "https://i.ebayimg.com/a.jpg" },
    { title: "2026 DRAGON BALL SUPER CARD GAME FUSION WORLD PRUEBA GOGETA PSA 10", soldPrice: "75", soldCurrency: "USD", endedAt: "2026-12-02", itemId: "p2", keyword: "dragon ball fusion world psa 10", fullResThumbnailUrl: "https://i.ebayimg.com/b.jpg" },
  ];
  const labels: Record<string, string> = {
    "https://i.ebayimg.com/a.jpg": "2026DBSFW #FB99-122 GOGETA GEM MT 10 SUPER ALTERNATE ART 123456789",
    "https://i.ebayimg.com/b.jpg": "2026DBSFW GOGETA GEM MT 10 123456780", // sin número: no se adivina
  };
  const stats = await importApify(items, { dryRun: true, readLabel: async (u) => labels[u] ?? null });
  assert.equal(stats.matched, 1);
  assert.equal(stats.byPhoto, 1);
  assert.equal(stats.noNumber, 1);
  assert.equal(stats.sample[0].product_id, SUPER);
});

test("sueltas: grado vacío; fuera otras casas, sellado y preventa; abreviaturas japonesas", () => {
  assert.equal(gradeOfSale("Vegeta R ST01-066 [PAR] Story Booster Dragon Ball Fusion World Japanese"), "");
  assert.equal(gradeOfSale("Son Goku FB05-053 PSA 10"), "psa10");
  assert.equal(gradeOfSale("Vegito SCR BGS 9.5 Japanese"), null);
  assert.equal(gradeOfSale("Fusion World FB02 Blazing Aura Booster Box Japanese Sealed"), null);
  assert.equal(gradeOfSale("[Pre-Sale]Dragon Ball Fusion World REACH THE GOD FB12 Japanese"), null);
  assert.equal(gradeOfSale("Goku PSA 7.5 FB01-001"), null); // PSA sin grado entero
  assert.match(normalizeTitle("Vegeta R ST01-066 [PAR] Story Booster"), /Parallel/);
  assert.match(normalizeTitle("Goku #FB11-088 Jp"), /Japanese/);
  assert.match(normalizeTitle("[JPN] Cell FB10-123"), /Japanese/);
  assert.doesNotMatch(normalizeTitle("Gogeta JP FB09-122"), /\bJP\b/);
});

test("suelta japonesa: empata con la carta japonesa y le pone precio", async () => {
  const JSET = 990952, JBASE = 990960, JALT = 990961;
  await pool.query("delete from products where set_id = $1", [JSET]);
  await pool.query("delete from sets where id = $1", [JSET]);
  // En una base nueva (CI) el juego japonés todavía no existe: lo crea la sincronización.
  await pool.query("insert into games (id, name, display_name, enabled) values (1080, 'Fusion World Japan', 'Dragon Ball Fusion World (Japón)', true) on conflict (id) do nothing");
  await pool.query("insert into sets (id, game_id, name, published_on) values ($1, 1080, 'Prueba JP', '2099-01-01')", [JSET]);
  await pool.query(
    "insert into products (id, game_id, set_id, name, number, rarity, is_card) values ($2, 1080, $1, 'Vegeta', 'ZZ01-066', 'R', true), ($3, 1080, $1, 'Vegeta (Alternate Art)', 'ZZ01-066', 'R', true)",
    [JSET, JBASE, JALT],
  );
  try {
    const items = [
      { title: "Vegeta R ZZ01-066 [PAR] Story Booster Dragon Ball Fusion World Japanese", soldPrice: "12.00", soldCurrency: "USD", endedAt: "2026-12-04", itemId: "j1", keyword: "dragon ball fusion world japanese single" },
      { title: "Vegeta ZZ01-066 Dragon Ball Fusion World JPN NM", soldPrice: "1.50", soldCurrency: "USD", endedAt: "2026-12-03", itemId: "j2", keyword: "dragon ball fusion world japanese single" },
      { title: "Vegeta ZZ01-066 Dragon Ball Fusion World Japanese CGC 10", soldPrice: "50", soldCurrency: "USD", endedAt: "2026-12-03", itemId: "j3", keyword: "dragon ball fusion world japanese single" },
    ];
    const stats = await importApify(items, { label: "prueba-jp" });
    assert.equal(stats.matched, 2);
    assert.equal(stats.byKind["jp suelta"], 2);
    const price = await pool.query("select product_id, market::float8 as m from prices_current where product_id = any($1::int[]) and sub_type = 'Normal' and source = 'ebay' order by product_id", [[JBASE, JALT]]);
    assert.deepEqual(price.rows.map((r) => [r.product_id, r.m]), [[JBASE, 1.5], [JALT, 12]]);
  } finally {
    await pool.query("delete from products where set_id = $1", [JSET]);
    await pool.query("delete from sets where id = $1", [JSET]);
  }
});

test("Pokémon y One Piece: número suelto de la etiqueta PSA (#104) con el set en el título", () => {
  assert.equal(numKey("104/108"), "104");
  assert.equal(numKey("015/102"), "15");
  assert.equal(numKey("ST29-001"), "1");
  assert.equal(numKey("TG19/TG30"), "TG19");
  assert.equal(numKey("SWSH050"), "SWSH50");
  assert.deepEqual(looseKeysIn("White Flare SV11W #045 GEM MINT"), ["45"]);
  assert.deepEqual(looseKeysIn("Galarian Zapdos V TG19 Astral Radiance"), ["TG19"]);
  assert.deepEqual(looseKeysIn("PSA 10 #FB99-122 Gogeta"), []);
  const pk = (id: number, name: string, number: string, set_name: string, set_code: string | null = null): Candidate => ({ id, game_id: 3, name, number, set_name, set_code });
  const ray = [pk(1, "Rayquaza EX (75)", "75/108", "XY - Roaring Skies", "ROS"), pk(2, "Rayquaza EX (104 Full Art)", "104/108", "XY - Roaring Skies", "ROS"), pk(3, "Rayquaza", "104/113", "Legendary Treasures", "LTR")];
  const pick = (t: string, c: Candidate[]) => pickProduct(normalizeTitle(t), "en", gradeOfSale(t)!, c, looseKeysIn(t))?.id ?? null;
  assert.equal(pick("2015 POKEMON XY ROARING SKIES #104 FULL ART/RAYQUAZA EX PSA 7", ray), 2);
  assert.equal(pick("POKEMON RAYQUAZA EX FULL ART #104 PSA 7", ray), null); // sin set no se adivina
  assert.equal(pick("Rayquaza EX 104/113 Roaring Skies PSA 7", ray), 3); // manda el número completo
  // "Special Illustration Rare" es rareza, no la versión "special"; "card" tras el número no es un lote.
  assert.equal(pick("2025 PSA 9 Pokemon White Flare Hydreigon ex SIR 169/086 card Mint", [pk(4, "Hydreigon ex", "169/086", "SV: White Flare", "WHT")]), 4);
  // Base Set (Shadowless) solo si el título lo dice.
  const base = [pk(5, "Venusaur", "015/102", "Base Set", "BS"), pk(6, "Venusaur", "015/102", "Base Set (Shadowless)", "BS")];
  assert.equal(pick("PSA 9 Venusaur Holo 15/102 Base Set Unlimited English POKEMON", base), 5);
  assert.equal(pick("PSA 9 Venusaur Holo 15/102 Base Set Shadowless POKEMON", base), 6);
  // Master Ball: "poke" de "Pokemon" no cuenta como "Poke Ball".
  const gig = [pk(7, "Gigalith", "048/086", "SV: White Flare", "WHT"), pk(8, "Gigalith (Master Ball Pattern)", "048/086", "SV: White Flare", "WHT"), pk(9, "Gigalith (Poke Ball Pattern)", "048/086", "SV: White Flare", "WHT")];
  assert.equal(pick("POKEMON PSA 10 GIGALITH Master Ball Reverse Holo White Flare #048 GEM MINT", gig), 8);
  const op = (id: number, name: string, number: string, set_name: string, set_code: string): Candidate => ({ id, game_id: 68, name, number, set_name, set_code });
  assert.equal(pick("2026 ONE PIECE OP17-THE WORLD'S STRONGEST WARRIORS #084 TONY TONY.CHOPPER PSA 10",
    [op(10, "Tony Tony.Chopper", "OP17-084", "OP17: The World's Strongest Warriors", "OP17"), op(11, "Nami", "OP16-084", "OP16: The Time of Battle", "OP16")]), 10);
});

test("otros idiomas no cuentan", () => {
  assert.equal(gradeOfSale("2022 ONE PIECE CHINESE OP01-ROMANCE DAWN #120 SHANKS PSA 10"), null);
  assert.equal(gradeOfSale("2026 ONE PIECE KOREAN OP13 #118 MONKEY D LUFFY PSA10"), null);
  assert.equal(gradeOfSale("2024 POKEMON INDONESIAN SV-P PROMO #190 PIKACHU PSA 10"), null);
});
