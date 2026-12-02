// Lector de la página de vendidas de eBay con HTML de muestra (mismo acomodo que la página real, diseño s-card y s-item).
import { test } from "node:test";
import assert from "node:assert/strict";
import { average, ebayQuery, isChallenge, parseSold, parseUsd, soldUrl } from "../src/ebay.js";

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
  assert.equal(average(s), 683.33);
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
  assert.equal(ebayQuery("Charizard (Holo)", "4/102", "Base Set"), "Charizard 4/102");
  assert.equal(ebayQuery("Booster Box", null, "Team Up"), "Booster Box Team Up");
  assert.match(soldUrl("a b"), /LH_Sold=1&LH_Complete=1/);
});
