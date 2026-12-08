// Kayou (inglés): lectura del sitio oficial (Next.js) y cómo se buscan sus ventas en eBay.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ebayQuery, kayouParts, keepSale } from "../src/ebay.js";
import { cardName, jsonAfter, kayouSetName, lightImage, parseIps, parseSeriesPage, releaseMonth, rscText } from "../src/sync/kayou.js";

const push = (obj: string) => `<script>self.__next_f.push([1,${JSON.stringify(obj)}])</script>`;

test("lee licencias y series de cartas (sin mercancía) de la página de colecciones", () => {
  const data = { ips: [{ id: "ip-1", name: "Naruto", productTypes: [{ id: "c", label: "Collectible Cards" }, { id: "m", label: "Merchandise" }],
    sections: [
      { eyebrow: "Smriti Collectible Cards", title: "Heaven Scroll", series: [{ id: "series-a", title: "Series 1", productTypeId: "c" }] },
      { eyebrow: "Merchandise", title: "Acrylic Stand", series: [{ id: "series-b", title: "Series 1", productTypeId: "m" }] },
    ] }] };
  const html = push(`5:["$","$L12",null,{"data":${JSON.stringify(data)}}]\n`);
  assert.deepEqual(parseIps(html), [{ ip: "Naruto", ipId: "ip-1", section: "Heaven Scroll", id: "series-a", title: "Series 1" }]);
});

test("lee las cartas de una serie, con fotos ligeras, portada y fecha", () => {
  const detail = { id: "series-a", cards: [
    { id: "merch-1", name: "Sasuke Uchiha", rarity: "SSR", idCode: "NRSA01-SSR-019L3", image: "https://s/x/a-733-1029.png", backImage: "https://s/x/b.png" },
    { id: "merch-2", name: "Enter!\n1/5", rarity: "R", idCode: "NRSA01-R-001L1", image: "https://s/x/c-1029-733.png" },
    { id: "merch-3", name: "", rarity: "SPR※", idCode: "※BP02-SPR26", image: "https://s/x/d.png" },
  ], editions: [{ heroBoxImage: "https://s/x/box-1263-2188.png", productSpecs: [{ label: "Release Date", value: "September 2025" }] }] };
  const s = parseSeriesPage(push(`5:["$","$L12",null,{"detail":${JSON.stringify(detail)}}]\n`), { id: "series-a", ip: "Naruto", ipId: "ip-1", section: "Heaven Scroll", title: "Series 1" });
  assert.equal(s?.cards.length, 3);
  assert.equal(s?.cards[1].name, "Enter! (1/5)");
  assert.equal(s?.cards[2].name, "BP02-SPR26");
  assert.equal(s?.cover, "https://s/x/box-1263-2188.webp");
  assert.equal(s?.releasedOn, "2025-09-01");
  assert.equal(s?.code, "NRSA01");
  assert.equal(parseSeriesPage(push('5:["$",null,{"detail":{"cards":[]}}]\n'), { id: "x", ip: "x", ipId: "x", section: "x", title: "x" }), null);
});

test("ayudas: rscText, jsonAfter, nombres y fechas", () => {
  assert.equal(rscText(push("hola ") + push("mundo")), "hola mundo");
  assert.deepEqual(jsonAfter('x "a":{"b":"}{","c":[1,2]} y', '"a":'), { b: "}{", c: [1, 2] });
  assert.equal(jsonAfter("nada", '"a":'), null);
  assert.equal(kayouSetName("Chapter Jin", "Series 2"), "Chapter Jin - Series 2");
  assert.equal(kayouSetName("Breath Edition", "Seires 1"), "Breath Edition - Series 1");
  assert.equal(kayouSetName("Daily", "Daily"), "Daily");
  assert.equal(releaseMonth("November 2026"), "2026-11-01");
  assert.equal(releaseMonth("soon"), null);
  assert.equal(lightImage("https://s/a.png"), "https://s/a.webp");
  assert.equal(cardName("A\nB\n2/5"), "A B (2/5)");
});

test("eBay: la búsqueda y el filtro de Kayou usan nombre, rareza y número; los otros juegos no cambian", () => {
  assert.deepEqual(kayouParts("NRSA01-SSR-021L3"), { set: "NRSA01", rarity: "SSR", n: 21 });
  for (const n of ["OP18-001", "BT1-010", "UA01ST/CGH-1-001", "ZZ01-066", "002/103", "BP01-CR12", null]) assert.equal(kayouParts(n), null);
  const q = ebayQuery("Naruto Uzumaki", "NRSA01-SSR-021L3", "Heaven Scroll - Series 1");
  assert.match(q, /^Kayou Naruto Uzumaki SSR 21 /);
  assert.match(q, /-japanese/);
  assert.equal(keepSale("2025 Kayou Naruto Uzumaki SSR 021 Heaven Scroll", "en", "Naruto Uzumaki", "x", "NRSA01-SSR-021L3"), true);
  assert.equal(keepSale("Kayou Naruto Uzumaki SR 021", "en", "Naruto Uzumaki", "x", "NRSA01-SSR-021L3"), false);
  assert.equal(keepSale("Kayou Naruto Uzumaki SSR 022", "en", "Naruto Uzumaki", "x", "NRSA01-SSR-021L3"), false);
  assert.equal(keepSale("Naruto Uzumaki SSR 021 card", "en", "Naruto Uzumaki", "x", "NRSA01-SSR-021L3"), false);
  assert.equal(keepSale("Kayou Naruto Uzumaki SSR 21 PSA 10", "en", "Naruto Uzumaki", "x", "NRSA01-SSR-021L3", "psa10"), true);
  assert.equal(keepSale("Kayou Naruto Uzumaki SSR 21 PSA 9", "en", "Naruto Uzumaki", "x", "NRSA01-SSR-021L3", "psa10"), false);
  assert.equal(ebayQuery("Monkey.D.Luffy", "OP01-001", "Romance Dawn"), ebayQuery("Monkey.D.Luffy", "OP01-001", "Romance Dawn"));
  assert.match(ebayQuery("Monkey.D.Luffy", "OP01-001", "Romance Dawn"), /^Monkey\.D\.Luffy OP01-001 /);
});
