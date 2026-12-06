// Escáner: armado de cartas a partir de las líneas que leyó el OCR (fotos reales de prueba de Ogar,
// ya pasadas por PaddleOCR y guardadas en fixtures/scan) y búsqueda tolerante a letras mal leídas.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { attachZoneCode, codeAlts, codeLines, codeQuery, findNumber, groupCards, nameCandidates, nameLines, suggestQuery, translateJapanese, zoneCodes, type Match, type ScanLine } from "../../app/src/lib/scan.js";
import { pokemonFromJapanese } from "../../app/src/lib/scan-ja.js";
import { baseName, nameScore } from "../../app/src/lib/scan-match.js";
import { buildIndex, searchIndex } from "../src/scan-index.js";
import { rankMatches } from "../src/scan.js";

test("encuentra el número de colección en varios formatos", () => {
  assert.equal(findNumber("Illus. Mitsuhiro Arita  4/102 ★"), "4/102");
  assert.equal(findNumber("025 / 198"), "025/198");
  assert.equal(findNumber("OP01-001 L"), "OP01-001");
  assert.equal(findNumber("PRB02-006"), "PRB02-006");
  assert.equal(findNumber("MP25-EN001"), "MP25-EN001");
  assert.equal(findNumber("nada aquí"), null);
  // Lo que leyó PaddleOCR en las fotos: B leída como 8 y rareza pegada al código.
  assert.equal(findNumber("F803-132"), "FB03-132");
  assert.equal(findNumber("BT30-094SPR"), "BT30-094");
  assert.equal(findNumber("FP-048"), "FP-048");
  assert.equal(findNumber("FS12-02"), "FS12-02");
});

test("sugiere nombre + número y descarta texto de reglas", () => {
  const ocr = "Basic Pokémon\nCharizard 120 HP\nFire Spin 100\nWeakness Resistance Retreat Cost\nlllus. Mitsuhiro Arita 4/102\n";
  const s = suggestQuery(ocr);
  assert.equal(s.query, "Charizard 4/102");
  assert.ok(!nameCandidates(ocr).includes("Basic Pokémon"));
  // "Android 18" no pierde su número (antes se cortaba como si fueran puntos de vida).
  assert.equal(nameCandidates("Android 18")[0], "Android 18");
});

test("el parecido tolera las confusiones típicas del OCR", () => {
  assert.equal(baseName("Son Goku - FB03-036 (Judge Pack (Store Judge) 02)"), "Son Goku");
  assert.ok(nameScore("Doburo", "Dabura") > 0.8);
  assert.ok(nameScore("Son Gohon", "Son Gohan") > 0.9);
  assert.ok(nameScore("Hercule:GT", "Hercule : GT (Tournament Pack 04)") === 1);
  assert.ok(nameScore("RedRibbonRobot", "Red Ribbon Robot") === 1);
  // Una línea de reglas que solo menciona el nombre no cuenta como el nombre.
  assert.ok(nameScore("On Play ifyour Leaderis Goku Black add up to1", "Goku Black") < 0.6);
});

// Mini catálogo con los nombres de las fotos y otros parecidos de varios juegos.
const NAMES = [
  "Piccolo", "Frieza", "Gotenks", "Ginyu", "Vegeta", "Bulma", "Son Goku", "Red Ribbon Robot", "Dabura", "Drum", "Krillin",
  "Hercule : GT - FB03-132", "Son Goten - FB08-121", "Energy Marker (E-08)", "Energy Marker (E-06)", "Trunks : Youth", "King Piccolo",
  "Vegeto", "Bulma, Adventure Begins", "Son Gohan", "Basil", "Double-Strike Explosion",
];
const DECOYS = ["Loto", "Thor", "Orim", "Dragon", "Ball", "Demonic Lore", "Tournament"];
const rows = [
  ...NAMES.map((name, i) => ({ id: i + 1, game_id: 80, name })),
  ...DECOYS.map((name, i) => ({ id: 1000 + i, game_id: 1, name })),
];
const index = buildIndex(rows);

test("el índice encuentra nombres mal leídos", () => {
  assert.equal(searchIndex(index, "Doburo")[0]?.entry.base, "Dabura");
  assert.ok(searchIndex(index, "Orum").some((h) => h.entry.base === "Drum"));
  assert.equal(searchIndex(index, "Bulmo")[0]?.entry.base, "Bulma");
});

/** Lo mismo que hace /scan/match pero contra el mini catálogo (sin base de datos). */
function scanOffline(lines: ScanLine[]) {
  const names = nameLines(lines), codes = codeLines(lines);
  const product = (id: number) => {
    const r = rows.find((x) => x.id === id)!;
    const number = r.name.match(/\(?(E-\d+|FB\d+-\d+)\)?$/)?.[1] ?? null;
    return { id, name: r.name, number, rarity: null, image_url: null, set_id: 1, set_name: "Set", game_id: r.game_id, game_name: "", market: null, change_pct: null };
  };
  const byLine = names.flatMap((n, k) => searchIndex(index, n.text, { limit: 3 }).flatMap((h) => h.entry.ids.map((id) => ({ ...product(id), i: k + 1 }))));
  const codeList = [...new Set(codes.map((c) => c.code))];
  const byCode = rows.map((r) => product(r.id)).filter((p) => p.number && codeList.includes(p.number)).map((p) => ({ ...p, code: p.number! }));
  const r = rankMatches(names.map((n) => n.text), byLine, codeList, byCode);
  const m = new Map<number, Match[]>();
  names.forEach((n, k) => m.set(n.i, r.lines[k] as unknown as Match[]));
  return groupCards(lines, m, new Map(Object.entries(r.codes) as [string, Match[]][]));
}
const fixture = (f: string): ScanLine[] => JSON.parse(readFileSync(new URL(`./fixtures/scan/${f}.json`, import.meta.url), "utf8"));
const top = (cards: ReturnType<typeof scanOffline>) => cards.map((c) => baseName(c.candidates[0]?.name ?? ""));

test("lote de 12 cartas: 11 con nombre legible, en orden de lectura", () => {
  const cards = scanOffline(fixture("loteC"));
  // "Vegeta" se leyó "Vegeto", que también es carta: sale Vegeto primero y Vegeta entre las opciones.
  assert.ok(cards[4].candidates.slice(0, 5).some((m) => baseName(m.name) === "Vegeta"));
  assert.deepEqual(top(cards).map((n) => (n === "Vegeto" ? "Vegeta" : n)), [
    "Piccolo", "Frieza", "Gotenks", "Ginyu", "Vegeta", "Gotenks", "Bulma", "Son Goku", "Red Ribbon Robot", "Bulma", "Piccolo",
  ]);
});

test("ignora el post-it y las etiquetas de habilidad", () => {
  const names = top(scanOffline(fixture("lote3")));
  assert.deepEqual([...names].sort(), ["Energy Marker", "Energy Marker", "Son Goten"]);
});

test("carta suelta: nombre y código juntos", () => {
  const cards = scanOffline(fixture("hercule"));
  assert.equal(cards.length, 1);
  assert.equal(cards[0].code, "FB03-132");
  assert.equal(baseName(cards[0].candidates[0].name), "Hercule : GT");
});

// --- Fotos de Ogar del 5 dic: PSA, Pokémon (inglés, español y japonés), One Piece en mica y promos. ---
// Mini catálogo con números y juegos reales (de TCGCSV), con sus parecidos para que haya de dónde escoger.
type Row = { id: number; game_id: number; game_name: string; set_id: number; name: string; number: string | null };
const CAT: Row[] = [
  { id: 1, game_id: 80, game_name: "Dragon Ball Super Fusion World", set_id: 1, name: "Vegito - FB02-139 (Alternate Art)", number: "FB02-139" },
  { id: 2, game_id: 80, game_name: "Dragon Ball Super Fusion World", set_id: 1, name: "Vegito - FB02-139 (Super Alternate Art)", number: "FB02-139" },
  { id: 3, game_id: 80, game_name: "Dragon Ball Super Fusion World", set_id: 1, name: "Vegito", number: "FB02-139" },
  { id: 4, game_id: 80, game_name: "Dragon Ball Super Fusion World", set_id: 2, name: "Vegito", number: "FB04-046" },
  { id: 10, game_id: 3, game_name: "Pokémon", set_id: 10, name: "Lugia", number: "149/147" },
  { id: 11, game_id: 85, game_name: "Pokémon (Japón)", set_id: 11, name: "Lugia", number: "055/076" },
  { id: 12, game_id: 85, game_name: "Pokémon (Japón)", set_id: 12, name: "Fire Crystal", number: "083/095" },
  { id: 13, game_id: 3, game_name: "Pokémon", set_id: 13, name: "Tapu Bulu GX (Secret)", number: "149/147" },
  { id: 20, game_id: 3, game_name: "Pokémon", set_id: 20, name: "Eevee", number: "125/187" },
  { id: 21, game_id: 3, game_name: "Pokémon", set_id: 21, name: "Eevee ex", number: "174" },
  { id: 22, game_id: 3, game_name: "Pokémon", set_id: 21, name: "Eevee - 200 (Cosmos Holo)", number: "200" },
  { id: 23, game_id: 3, game_name: "Pokémon", set_id: 22, name: "Salamence ex", number: "156/128" },
  { id: 24, game_id: 85, game_name: "Pokémon (Japón)", set_id: 23, name: "Salamence", number: "045/067" },
  { id: 25, game_id: 85, game_name: "Pokémon (Japón)", set_id: 24, name: "Raikou", number: "015/076" },
  { id: 26, game_id: 3, game_name: "Pokémon", set_id: 25, name: "Ivysaur", number: "015/076" },
  { id: 27, game_id: 85, game_name: "Pokémon (Japón)", set_id: 26, name: "Ninetales V", number: "098/096" },
  { id: 28, game_id: 3, game_name: "Pokémon", set_id: 27, name: "Shiftry", number: "098/096" },
  { id: 29, game_id: 3, game_name: "Pokémon", set_id: 21, name: "Mewtwo", number: "052" },
  { id: 30, game_id: 3, game_name: "Pokémon", set_id: 28, name: "Mewtwo", number: "150/165" },
  { id: 40, game_id: 68, game_name: "One Piece Card Game", set_id: 40, name: "Monkey.D.Luffy (010) (Dodgers x ONE PIECE)", number: "EB02-010" },
  { id: 41, game_id: 68, game_name: "One Piece Card Game", set_id: 41, name: "Monkey.D.Luffy", number: "OP05-060" },
  { id: 42, game_id: 68, game_name: "One Piece Card Game", set_id: 42, name: "Striker", number: "OP03-020" },
  { id: 43, game_id: 68, game_name: "One Piece Card Game", set_id: 43, name: "Law & Bepo", number: "ST24-004" },
  { id: 44, game_id: 68, game_name: "One Piece Card Game", set_id: 44, name: "Law & Bepo (SP)", number: "ST24-004" },
  { id: 31, game_id: 85, game_name: "Pokémon (Japón)", set_id: 30, name: "Cinccino", number: "158/086" },
  { id: 32, game_id: 85, game_name: "Pokémon (Japón)", set_id: 31, name: "Cinccino", number: "060/071" },
  { id: 33, game_id: 85, game_name: "Pokémon (Japón)", set_id: 32, name: "Radiant Charizard", number: "001/038" },
  { id: 34, game_id: 85, game_name: "Pokémon (Japón)", set_id: 33, name: "Radiant Charizard", number: "015/172" },
  { id: 35, game_id: 85, game_name: "Pokémon (Japón)", set_id: 26, name: "Ninetales V", number: "013/096" },
  { id: 46, game_id: 68, game_name: "One Piece Card Game", set_id: 45, name: "Nami", number: "OP11-041" },
  { id: 47, game_id: 68, game_name: "One Piece Card Game", set_id: 46, name: "Nami", number: "OP16-091" },
  { id: 45, game_id: 68, game_name: "One Piece Card Game", set_id: 44, name: "Mr.2.Bon.Kurei(Bentham) (TR)", number: "OP18-049" },
];
const catIndex = buildIndex(CAT);

/** Como /scan/match + la pantalla: nombres, códigos (con otras lecturas) y números sueltos solo entre nombres leídos. */
function scanPhoto(raw: ScanLine[]) {
  const lines = translateJapanese(raw);
  const names = nameLines(lines), q = codeQuery(codeLines(lines));
  const product = (r: Row) => ({ id: r.id, name: r.name, number: r.number, rarity: null, image_url: null, set_id: r.set_id, set_name: "Set", game_id: r.game_id, game_name: r.game_name, market: null, change_pct: null });
  const byLine = names.flatMap((n, k) => searchIndex(catIndex, n.text, { limit: 3 }).flatMap((h) => h.entry.ids.map((id) => ({ ...product(CAT.find((r) => r.id === id)!), i: k + 1 }))));
  const near = new Set(names.flatMap((n) => searchIndex(catIndex, n.text, { limit: 8, min: 0.75 }).flatMap((h) => h.entry.ids)));
  const byCode = [
    ...CAT.filter((r) => r.number && q.codes.includes(r.number)),
    ...CAT.filter((r) => r.number && q.weak.includes(r.number) && near.has(r.id)),
  ].map((r) => ({ ...product(r), code: r.number! }));
  const r = rankMatches(names.map((n) => n.text), byLine, [...q.codes, ...q.weak], byCode);
  const m = new Map<number, Match[]>();
  names.forEach((n, k) => m.set(n.i, r.lines[k] as unknown as Match[]));
  return groupCards(lines, m, new Map(Object.entries(r.codes) as [string, Match[]][]));
}

test("códigos con basura pegada y otras lecturas", () => {
  assert.equal(findNumber("120098/09658"), "098/096");
  assert.equal(findNumber("13015/076"), "015/076");
  assert.equal(findNumber("3156/128"), "156/128");
  assert.ok(codeAlts("PST24-0045").includes("ST24-004"));
  assert.equal(nameCandidates("S'TRIKE").length, 0);
});

test("PSA: una sola carta, con el código y la calificación de la etiqueta", () => {
  const cards = scanPhoto(fixture("psa-vegito"));
  assert.equal(cards.length, 1);
  assert.equal(cards[0].code, "FB02-139");
  assert.equal(cards[0].grade, "PSA 10");
  assert.equal(cards[0].candidates[0].name, "Vegito - FB02-139 (Super Alternate Art)");
});

test("Pokémon en español: el número de abajo confirma el nombre de arriba y el ataque no es otra carta", () => {
  const cards = scanPhoto(fixture("lugia-es"));
  assert.equal(cards.length, 1);
  assert.equal(cards[0].code, "149/147");
  assert.equal(cards[0].candidates[0].id, 10);
});

test("carpeta de Pokémon: promos por número suelto, 'ex' por código y japonesas por código", () => {
  const cards = scanPhoto(fixture("carpeta-pokemon"));
  const byTop = new Map(cards.map((c) => [c.candidates[0]?.name, c]));
  assert.equal(byTop.get("Eevee ex")?.code, "174");
  assert.equal(byTop.get("Salamence ex")?.code, "156/128");
  // Japonesas: sin nombre legible, pero el código sí, y con letras japonesas alrededor van primero las de Japón.
  assert.equal(byTop.get("Raikou")?.code, "015/076");
  assert.equal(byTop.get("Ninetales V")?.code, "098/096");
});

test("promo de Mewtwo: el 052 suelto confirma la versión", () => {
  const cards = scanPhoto(fixture("mewtwo-promo"));
  assert.equal(cards.length, 1);
  assert.equal(cards[0].code, "052");
  assert.equal(cards[0].candidates[0].id, 29);
});

test("One Piece en mica: el atributo STRIKE no es carta y el código con la rareza pegada sí se encuentra", () => {
  assert.deepEqual(scanPhoto(fixture("luffy-promo")).map((c) => c.candidates[0].id), [40]);
  const cards = scanPhoto(fixture("law-bepo"));
  assert.deepEqual(cards.map((c) => c.code), ["ST24-004", "OP18-049"]);
});

test("japonés: el título en katakana se busca por su nombre en inglés", () => {
  assert.equal(pokemonFromJapanese("キュウコンV"), "Ninetales V");
  assert.equal(pokemonFromJapanese("かがやくリザードン"), "Radiant Charizard");
  assert.equal(pokemonFromJapanese("マリィのモルペコ"), "Marnie's Morpeko");
  assert.equal(pokemonFromJapanese("キュウコソV"), "Ninetales V"); // una letra mal leída
  assert.equal(pokemonFromJapanese("ともだちのわ"), null); // un ataque no es un Pokémon
  assert.equal(pokemonFromJapanese("このポクモンについているエネルギーを1優黄は"), null);
});

test("carpeta japonesa leída con el segundo lector: salen por nombre y el número confirma la versión", () => {
  const cards = scanPhoto(fixture("carpeta-pokemon-ja"));
  const byTop = new Map(cards.map((c) => [c.candidates[0]?.name, c]));
  assert.equal(byTop.get("Ninetales V")?.code, "098/096");
  assert.equal(byTop.get("Radiant Charizard")?.code, "001/038"); // "0017038": la diagonal leída como 7
  assert.ok(byTop.has("Cinccino"));
});

test("código leído de cerca: se pega solo si es de una carta con el mismo nombre", () => {
  assert.equal(findNumber("OP110411"), "OP11-041");
  const codes = zoneCodes(["LIFE", "OP11-0411", "at Crew"]);
  assert.ok(codes.includes("OP11-041"));
  const nami = (id: number, number: string) => ({ id, name: "Nami", number, score: 1 });
  const card = { title: { text: "Nami", score: 1, x: 0, y: 0, w: 10, h: 10 }, code: null, box: { x: 0, y: 0, w: 1, h: 1 }, candidates: [nami(47, "OP16-091"), nami(46, "OP11-041")] };
  const byCode = new Map([["OP11-041", [nami(46, "OP11-041")]], ["OP11-0411", [{ id: 9, name: "Zoro", number: "OP11-0411", score: 0 }]]]);
  assert.ok(attachZoneCode(card, codes, byCode));
  assert.equal(card.code, "OP11-041");
  assert.equal(card.candidates[0].id, 46);
  // Un número de otra carta no cambia nada.
  const other = { ...card, code: null, candidates: [nami(47, "OP16-091")] };
  assert.equal(attachZoneCode(other, ["OP11-0411"], byCode), false);
});
