// Lector de la página de vendidas de eBay con HTML de muestra (mismo acomodo que la página real, diseño s-card y s-item).
import { test } from "node:test";
import assert from "node:assert/strict";
import { average, cleanName, ebayQuery, eventWords, variantWords, hasNumber, isChallenge, keepSale, langFor, parseMxn, sameVariant, parseSold, parseUsd, soldUrl } from "../src/ebay.js";

const card = (title: string, price: string, sold: string) => `
<li class="s-card s-card--horizontal s-card--pagination-below" id="item1"><div><div class="s-card__caption"><span class="su-styled-text positive default">${sold}</span></div>
<a class="s-card__link" href="https://www.ebay.com/itm/1"><div class="s-card__title"><span class="su-styled-text primary default">${title}</span><span class="clipped">Opens in a new window or tab</span></div></a>
<div class="s-card__attribute-row"><span class="su-styled-text positive bold large-1 s-card__price">${price}</span></div></div></li>`;

const page = `<html><ul class="srp-results srp-list">
<li class="s-card s-card--horizontal"><div class="s-card__title"><span>Shop on eBay</span></div><span class="s-card__price">$20.00</span></li>
${card("Charizard 4/102 Base Set Holo", "$410.00", "Sold  Dec 2, 2026")}
${card("Charizard 4/102 Base Unlimited", "$1,250.50", "Sold  Dec 1, 2026")}
${card("Charizard lot", "$5.00 to $9.00", "Sold  Nov 30, 2026")}
${card("Charizard 4/102 PSA", "$389.50", "Sold  Nov 29, 2026")}
<li class="s-item s-item__pl-on-bottom"><div class="s-item__title"><span role="heading">New Listing Charizard 4/102 old layout</span></div><span class="s-item__price">$300.00</span><span class="s-item__caption--signal POSITIVE"><span>Sold  Nov 28, 2026</span></span></li>
</ul></html>`;

test("lee ventas en orden, ignora el anuncio falso y los rangos", () => {
  const s = parseSold(page);
  assert.deepEqual(s.map((x) => x.price), [410, 1250.5, 389.5, 300]);
  assert.equal(s[0].title, "Charizard 4/102 Base Set Holo");
  assert.equal(s[0].date, "Dec 2, 2026");
  assert.equal(s[3].title, "Charizard 4/102 old layout");
  assert.equal(average(s), 410);
  assert.equal(average(s.slice(0, 2)), 830.25);
  assert.equal(average([]), null);
});

test("precios: solo dólares, sin rangos ni otras monedas", () => {
  assert.equal(parseUsd("$1,234.56"), 1234.56);
  assert.equal(parseUsd("US $12.00"), 12);
  assert.equal(parseUsd("MXN $2 861.01"), null);
  assert.equal(parseUsd("$5.00 to $9.00"), null);
});

test("detecta verificación y arma la búsqueda", () => {
  assert.equal(isChallenge("<title>Pardon Our Interruption...</title>"), true);
  assert.equal(isChallenge(page), false);
  const minus = "-psa -bgs -cgc -sgc -pcg -graded -lot -proxy -custom";
  assert.equal(ebayQuery("Charizard (Holo)", "4/102", "Base Set"), `Charizard 4/102 ${minus} -japanese -japan`);
  assert.equal(ebayQuery("Booster Box", null, "Team Up"), `Booster Box Team Up ${minus} -japanese -japan`);
  // Pokémon (Japón) trae el número en el nombre: no se repite.
  assert.equal(ebayQuery("Alolan Exeggutor - 002/103", "002/103", "M6a", "jp"), `Alolan Exeggutor 002/103 japanese ${minus}`);
  assert.equal(ebayQuery("Monkey.D.Luffy (Alternate Art)", "OP01-024", "Romance Dawn", "jp"), `Monkey.D.Luffy OP01-024 japanese ${minus}`);
  assert.match(soldUrl("a b"), /LH_Sold=1&LH_Complete=1/);
});

test("solo cuenta ventas de la carta suelta y del idioma correcto", () => {
  assert.equal(keepSale("Monkey D Luffy OP01-024 Japanese Romance Dawn", "jp"), true);
  assert.equal(keepSale("Luffy OP01-024 JPN NM", "jp"), true);
  assert.equal(keepSale("Luffy OP01-024 English NM", "jp"), false);
  assert.equal(keepSale("Luffy OP01-024 Japanese PSA 10", "jp"), false);
  assert.equal(keepSale("Japanese One Piece lot 50 cards", "jp"), false);
  assert.equal(keepSale("Charizard 4/102 Base Set Holo", "en"), true);
  assert.equal(keepSale("Charizard 4/102 Japanese Base", "en"), false);
  assert.equal(keepSale("Lotad 70/160 Japanese", "jp"), true);
});

test("idioma por juego", () => {
  assert.equal(langFor(85, "en"), "jp");
  assert.equal(langFor(68, "jp"), "jp");
  assert.equal(langFor(68, "en"), "en");
  assert.equal(langFor(71, "jp"), null);
});

test("no mezcla la versión normal con la alterna, y el inicio de sesión cuenta como bloqueo", () => {
  assert.equal(sameVariant("Monkey.D.Luffy (Alternate Art)", "Monkey D. Luffy Alt Art OP05-119 SEC Japanese"), true);
  assert.equal(sameVariant("Monkey.D.Luffy (Alternate Art)", "Monkey D Luffy OP05-119 Parallel SEC Gear 5"), true);
  assert.equal(sameVariant("Monkey.D.Luffy (Alternate Art)", "Monkey D Luffy OP05-119 SEC Awakening of New Era"), false);
  assert.equal(sameVariant("Monkey.D.Luffy", "Monkey D Luffy OP05-119 SEC Awakening of New Era"), true);
  assert.equal(sameVariant("Monkey.D.Luffy", "Monkey D. Luffy SEC Special Alt Art Wanted Poster OP05-119"), false);
  assert.equal(keepSale("Luffy OP05-119 Gear 5 Alt Art SEC Holo PCG 10 japonés", "jp"), false);
  assert.equal(keepSale("Luffy OP05-119 Gear 5 Alt Art SEC japonés", "jp", "Monkey.D.Luffy (Alternate Art)"), true);
  assert.equal(isChallenge("<html></html>", "https://signin.ebay.com/ws/eBayISAPI.dll?SignIn"), true);
});

test("pesos de una cuenta en México, \"Vendido\" y reimpresiones", () => {
  const mx = `<ul class="srp-results">${card("Monkey D Luffy OP05-119 SEC Japanese", "MXN $2 059.34", "Vendido  30 nov 2026")}</ul>`;
  assert.deepEqual(parseSold(mx), []);
  assert.deepEqual(parseSold(mx, 20), [{ price: 102.97, date: "30 nov 2026", title: "Monkey D Luffy OP05-119 SEC Japanese" }]);
  assert.equal(parseMxn("MXN $113.85"), 113.85);
  const t = "Monkey D Luffy OP05-119 SEC PRB01 The Best Japanese";
  assert.equal(keepSale(t, "jp", "Monkey.D.Luffy", "Awakening of the New Era"), false);
  assert.equal(keepSale(t, "jp", "Monkey.D.Luffy", "Premium Booster -The Best-"), true);
  assert.equal(keepSale("Luffy Gear 5 Gold SP OP05-119 Japanese", "jp", "Monkey.D.Luffy", "Awakening of the New Era"), false);
  assert.equal(keepSale("Luffy Wanted Poster Alternate Art SP OP05-119 Japanese", "jp", "Monkey.D.Luffy (SP)", "x"), false);
  assert.equal(keepSale("Luffy OP05-119 TAG 9 Japanese", "jp"), false);
  assert.equal(keepSale("NM 10 Card Luffy OP05-119 Japanese", "jp"), false);
});

test("limpia nombres raros de TCGplayer para buscar", () => {
  assert.equal(cleanName("Goku Black - FB01-037 (Alternate Art (Parallel 01))", "FB01-037"), "Goku Black");
  assert.equal(cleanName("Alolan Exeggutor - 002/103", "002/103"), "Alolan Exeggutor");
  assert.equal(cleanName("Monkey.D.Luffy (Alternate Art)", "OP05-119"), "Monkey.D.Luffy");
  assert.equal(cleanName("Spider-Man", "1"), "Spider-Man");
  assert.equal(cleanName("Booster Box", null), "Booster Box");
});

test("la venta debe traer el número de la carta y no ser reimpresión ni varias copias", () => {
  assert.equal(hasNumber("FB01-037 Goku Black (R) Awakened Pulse", "FB01-037"), true);
  assert.equal(hasNumber("GOKU BLACK FB01 037 R", "FB01-037"), true);
  assert.equal(hasNumber("2024 Fusion World-Awakened Pulse-[FB01]-Blue", "FB01-037"), false);
  assert.equal(hasNumber("Alolan Exeggutor 2/103 Japanese", "002/103"), true);
  assert.equal(hasNumber("Charizard 4/102 Holo", "4/102"), true);
  assert.equal(hasNumber("Charizard 14/102 Holo", "4/102"), false);
  const base = (t: string) => keepSale(t, "en", "Charizard", "Base Set", "4/102");
  assert.equal(base("Pokémon TCG Charizard Base Set 4/102 Holo Unlimited"), true);
  assert.equal(base("Charizard Classic Collection 4/102 30th Celebration Holo"), false);
  assert.equal(keepSale("FB01-037 Goku Black Awakened Pulse X3", "en", "Goku Black", "Awakened Pulse", "FB01-037"), false);
});

test("la búsqueda lleva la versión especial y PSA sin comillas", () => {
  assert.deepEqual(variantWords("Monkey.D.Luffy (Alternate Art)"), ["Alternate Art"]);
  assert.deepEqual(variantWords("Monkey.D.Luffy (Alternate Art)", { altArt: false }), []);
  assert.deepEqual(variantWords("Professor's Research (Judge)"), ["Judge"]);
  assert.deepEqual(variantWords("Nami (Gold Energy Marker)"), ["Gold", "Energy Marker"]);
  assert.deepEqual(variantWords("Gold Dragon"), []);
  const q = ebayQuery("Nami (Gold Energy Marker)", "OP01-016", "Romance Dawn", "en", "psa10");
  assert.match(q, /^Nami Gold Energy Marker OP01-016 PSA 10 /);
  assert.doesNotMatch(q, /"/);
});

test("premios de torneo: solo empatan con la carta de premio", () => {
  assert.equal(sameVariant("Son Goku", "Dragon Ball Fusion World Son Goku FB07-104 SR Ultimate Battle Promo Japanese JP"), false);
  assert.equal(sameVariant("Vegeta - FS11-14 (Ultimate Battle 2026 Vol. 4 Winner)", "Vegeta FS11-14 Ultimate Battle Winner Promo"), true);
  assert.equal(sameVariant("Son Goku", "Son Goku FB04-129 SCR Ultra Limit Dragon Ball Fusion World Japanese"), true);
});

test("torneos, eventos y packs especiales: la etiqueta va en la búsqueda y en el título de la venta", () => {
  const goku = "Son Goku - FB05-053 (1st Anniversary Event Winner)";
  const set = "Tournament and Championship Promos";
  assert.match(ebayQuery(goku, "FB05-053", set, "en", "psa10"), /^Son Goku 1st Anniversary Event Winner FB05-053 PSA 10 /);
  assert.match(ebayQuery("Son Goku - FB05-053 (Tournament Pack -Winner- 06)", "FB05-053", set), /^Son Goku Tournament Pack Winner 06 FB05-053 /);
  assert.match(ebayQuery("Vegeta - FS11-14 (Ultimate Battle 2026 Vol. 4 Winner)", "FS11-14", set), /^Vegeta Ultimate Battle Vol. 4 Winner FS11-14 /);
  assert.match(ebayQuery("Son Goku - FB11-007", "FB11-007", "Brightness of Hope Release Event Cards"), /^Son Goku Release Event FB11-007 /);
  assert.deepEqual(eventWords(goku), ["anniversary", "winner"]);
  // La de aniversario empata con su venta (antes "anniversary" la marcaba como reimpresión) y no con la del Tournament Pack.
  assert.equal(keepSale("2025 Dragon Ball Fusion World Son Goku FB05-053 1st Anniversary Winner PSA 10", "en", goku, set, "FB05-053", "psa10"), true);
  assert.equal(keepSale("Son Goku FB05-053 Tournament Pack 06 Winner PSA 10", "en", goku, set, "FB05-053", "psa10"), false);
  assert.equal(keepSale("Son Goku FB05-053 1st Anniversary Winner PSA 10", "en", "Son Goku - FB05-053 (Tournament Pack -Winner- 06)", set, "FB05-053", "psa10"), false);
  assert.equal(keepSale("Son Goku FB05-053 Tournament Pack 06 Winner PSA 10", "en", "Son Goku - FB05-053 (Tournament Pack -Winner- 06)", set, "FB05-053", "psa10"), true);
  // Juez de tienda solo con su venta; la normal no se lleva las de juez ni las de evento de lanzamiento.
  assert.equal(sameVariant("Vegeta - FB01-001 (Store Judge)", "Vegeta FB01-001 Store Judge Promo"), true);
  assert.equal(sameVariant("Vegeta - FB01-001 (Store Judge)", "Vegeta FB01-001 Event Judge Promo"), false);
  assert.equal(sameVariant("Vegeta - FB01-001", "Vegeta FB01-001 Judge Promo"), false);
  assert.equal(sameVariant("Son Goku - FB11-007", "Son Goku FB11-007 Release Event Promo", "Brightness of Hope"), false);
  assert.equal(sameVariant("Son Goku - FB11-007", "Son Goku FB11-007 Release Event Promo", "Brightness of Hope Release Event Cards"), true);
});
