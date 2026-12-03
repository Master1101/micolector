import { test } from "node:test";
import assert from "node:assert/strict";
import { setBanner } from "../src/set-banner.js";

// Nombres reales comprobados contra el CDN de TCGplayer (3 dic 2026).
test("portada de TCGplayer: groupId + nombre sin espacios ni signos", () => {
  const b = "https://tcgplayer-cdn.tcgplayer.com/set_icon/";
  assert.equal(setBanner(24831, "ME06: Delta Reign"), `${b}24831ME06DeltaReign.png`);
  assert.equal(setBanner(23237, "SV: Scarlet & Violet 151"), `${b}23237SVScarletViolet151.png`);
  assert.equal(setBanner(24736, "OP17: The World's Strongest Warriors"), `${b}24736OP17TheWorldsStrongestWarriors.png`);
  assert.equal(setBanner(242, "Labyrinth_of_Nightmare"), `${b}242LabyrinthofNightmare.png`);
  assert.equal(setBanner(1663, "Base Set (Shadowless)"), `${b}1663BaseSetShadowless.png`);
});

test("sets japoneses oficiales no tienen portada de TCGplayer", () => {
  assert.equal(setBanner(1_400_000_123, "OP-01"), null);
});
