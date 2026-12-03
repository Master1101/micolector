// Escáner: armado de cartas a partir de las líneas que leyó el OCR (fotos reales de prueba de Ogar,
// ya pasadas por PaddleOCR y guardadas en fixtures/scan) y búsqueda tolerante a letras mal leídas.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { codeLines, findNumber, groupCards, nameCandidates, nameLines, suggestQuery, type Match, type ScanLine } from "../../app/src/lib/scan.js";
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
