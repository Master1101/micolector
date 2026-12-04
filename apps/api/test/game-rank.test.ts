import { test } from "node:test";
import assert from "node:assert/strict";
import { byPopularity } from "../src/game-rank.js";

test("ordena juegos por popularidad y deja desconocidos al final", () => {
  const names = ["Force of Will", "Pokémon (Japón)", "Magic: The Gathering", "Juego Nuevo", "Yu-Gi-Oh!", "One Piece Card Game",
    "Pokémon", "Dragon Ball Super Fusion World (Japón)", "Dragon Ball Super Fusion World", "Disney Lorcana", "One Piece (Japón)"];
  const out = byPopularity(names.map((name) => ({ name }))).map((g) => g.name);
  assert.deepEqual(out, ["Pokémon", "One Piece Card Game", "Magic: The Gathering", "Yu-Gi-Oh!", "Disney Lorcana", "Pokémon (Japón)",
    "One Piece (Japón)", "Dragon Ball Super Fusion World", "Dragon Ball Super Fusion World (Japón)", "Force of Will", "Juego Nuevo"]);
});
