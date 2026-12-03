// Nombres solo japoneses en letras latinas.
import { test } from "node:test";
import assert from "node:assert/strict";
import { romanize } from "../src/sync/romaji.js";

test("pasa nombres japoneses a letras latinas y deja igual lo que ya está en inglés", async () => {
  assert.equal(await romanize("Gundam (Alternate Art)"), "Gundam (Alternate Art)");
  assert.equal(await romanize("ザク"), "Zaku");
  const r = await romanize("アイドルマスター シャイニーカラーズ");
  assert.doesNotMatch(r, /[぀-ヿ㐀-鿿]/);
  assert.match(r, /^Aidoru Masuta/);
});
