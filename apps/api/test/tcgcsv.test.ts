import { test } from "node:test";
import assert from "node:assert/strict";
import { cardName, groupDate, toPriceRow, toProductRow, weekStart } from "../src/sync/tcgcsv.js";
import { searchTerms } from "../src/queries.js";

test("toProductRow saca número, rareza y marca cartas sueltas", () => {
  const row = toProductRow({
    productId: 589855,
    name: "Alolan Diglett",
    cleanName: "Alolan Diglett",
    imageUrl: "https://tcgplayer-cdn.tcgplayer.com/product/589855_200w.jpg",
    categoryId: 3,
    groupId: 23651,
    url: "https://www.tcgplayer.com/product/589855",
    modifiedOn: "2026-02-06T18:25:12.433",
    extendedData: [
      { name: "Number", displayName: "Card Number", value: "122/191" },
      { name: "Rarity", displayName: "Rarity", value: "Common" },
      { name: "HP", displayName: "HP", value: "50" },
    ],
  });
  assert.equal(row.number, "122/191");
  assert.equal(row.rarity, "Common");
  assert.equal(row.is_card, true);
  assert.equal(row.image_url, "https://tcgplayer-cdn.tcgplayer.com/product/589855_200w.jpg");
  // Atributos que la app no usa ya no se guardan (espacio en la base).
  assert.deepEqual(row.extended, {});
  assert.equal(row.tcgplayer_url, null);
});

test("toProductRow: producto sellado no es carta", () => {
  const row = toProductRow({
    productId: 565605, name: "Booster Pack", cleanName: null, imageUrl: null, categoryId: 3,
    groupId: 23651, url: null, modifiedOn: "2024-11-08T05:09:13.36",
    extendedData: [{ name: "CardText", displayName: "Card Text", value: "..." }],
  });
  assert.equal(row.is_card, false);
  assert.equal(row.number, null);
  assert.equal(row.image_url, null);
});

test("toPriceRow usa Normal si no hay variante", () => {
  const row = toPriceRow({
    productId: 1, lowPrice: 1, midPrice: 2, highPrice: 3, marketPrice: null, directLowPrice: null, subTypeName: "",
  });
  assert.equal(row.sub_type, "Normal");
  assert.equal(row.market, null);
});

test("weekStart regresa el lunes UTC", () => {
  assert.equal(weekStart(new Date("2026-12-02T16:00:00Z")), "2026-11-30"); // miércoles
  assert.equal(weekStart(new Date("2026-11-30T00:00:00Z")), "2026-11-30"); // lunes
  assert.equal(weekStart(new Date("2026-12-06T23:59:00Z")), "2026-11-30"); // domingo
});

test("searchTerms limpia comodines y espacios", () => {
  assert.deepEqual(searchTerms("  Pikachu   EX%_ "), ["pikachu", "ex"]);
  assert.deepEqual(searchTerms("   "), []);
});

test("apiPath traduce la URL de Vercel a la ruta interna", async () => {
  const { apiPath } = await import("../src/vercel.js");
  assert.equal(apiPath("/api?__path=search&q=pika"), "/search?q=pika");
  assert.equal(apiPath("/api?__path=cards/123"), "/cards/123");
  assert.equal(apiPath("/api?__path="), "/");
  assert.equal(apiPath("/api/search?q=pika"), "/search?q=pika");
});

test("rareza \"None\" se guarda vacía pero sigue siendo carta", () => {
  const row = toProductRow({
    productId: 1, name: "Energy Marker", cleanName: "Energy Marker", imageUrl: "", categoryId: 80, groupId: 2,
    url: "", modifiedOn: "2026-02-06T18:25:12.433", extendedData: [{ name: "Rarity", displayName: "Rarity", value: "None" }],
  });
  assert.equal(row.rarity, null);
  assert.equal(row.is_card, true);
});

test("cardName quita el número pegado al nombre solo si coincide con el de la carta", () => {
  assert.equal(cardName("Blanche - 090/071", "090/071"), "Blanche");
  assert.equal(cardName("Scizor - 7/12", "007/012"), "Scizor");
  assert.equal(cardName("Carbink - 212/SM-P", "212/SM-P"), "Carbink");
  assert.equal(cardName("Here Comes Team Rocket!", "15/82"), "Here Comes Team Rocket!");
  assert.equal(cardName("Pikachu - Full Art", "025/165"), "Pikachu - Full Art");
  assert.equal(cardName("Pikachu - 25", null), "Pikachu - 25");
});

test("groupDate ignora la fecha de generación en grupos sin fecha", () => {
  assert.equal(groupDate("2027-02-06T00:00:00"), "2027-02-06");
  assert.equal(groupDate("2026-12-02T20:00:06.8699317Z"), null);
  assert.equal(groupDate(null), null);
});
