// Lector del texto de una carta escaneada (vive en la app; se prueba aquí porque no depende de React Native).
import { test } from "node:test";
import assert from "node:assert/strict";
import { findNumber, nameCandidates, suggestQuery } from "../../app/src/lib/scan.js";

test("encuentra el número de colección en varios formatos", () => {
  assert.equal(findNumber("Illus. Mitsuhiro Arita  4/102 ★"), "4/102");
  assert.equal(findNumber("025 / 198"), "025/198");
  assert.equal(findNumber("OP01-001 L"), "OP01-001");
  assert.equal(findNumber("PRB02-006"), "PRB02-006");
  assert.equal(findNumber("MP25-EN001"), "MP25-EN001");
  assert.equal(findNumber("nada aquí"), null);
});

test("sugiere nombre + número y descarta texto de reglas", () => {
  // Texto tal como lo devolvió Tesseract en el navegador (con "lllus." mal leído).
  const ocr = "Basic Pokémon\nCharizard 120 HP\nFire Spin 100\nWeakness Resistance Retreat Cost\nlllus. Mitsuhiro Arita 4/102\n";
  const s = suggestQuery(ocr);
  assert.equal(s.query, "Charizard 4/102");
  assert.equal(s.number, "4/102");
  assert.ok(!nameCandidates(ocr).includes("Basic Pokémon"));
  assert.ok(!nameCandidates(ocr).some((n) => n.startsWith("Weakness")));
});
