// Títulos de cartas japonesas de Pokémon leídos en katakana → nombre en inglés, que es como la base guarda
// las cartas japonesas: "キュウコンV" → "Ninetales V", "かがやくリザードン" → "Radiant Charizard".
// Tolera letras mal leídas (busca el nombre más parecido). Sin React Native: se prueba en Node.
import { POKEMON_JA } from "./pokemon-ja";

let names: Map<string, string> | null = null;
const table = () => (names ??= new Map(POKEMON_JA.split("|").map((p) => p.split("=") as [string, string])));

/** Hiragana → katakana y medio ancho → ancho completo, para comparar igual lo leído y la tabla. */
const kata = (s: string) => s.normalize("NFKC").replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));

const PREFIX: [string, string][] = [
  ["カガヤク", "Radiant"], ["ヒカル", "Shining"], ["メガ", "Mega"], ["ガラル", "Galarian"], ["アローラ", "Alolan"],
  ["ヒスイ", "Hisuian"], ["パルデア", "Paldean"], ["ダーク", "Dark"],
];
/** Cartas "de entrenador" ("マリィのモルペコ" = "Marnie's Morpeko"). */
const TRAINERS: Record<string, string> = {
  マリィ: "Marnie", リーリエ: "Lillie", ホップ: "Hop", エリカ: "Erika", カスミ: "Misty", タケシ: "Brock", ロケット団: "Team Rocket",
  シロナ: "Cynthia", ナンジャモ: "Iono", ペパー: "Arven", ダイゴ: "Steven", ヒビキ: "Ethan", N: "N", スグリ: "Kieran", ネモ: "Nemona",
};
const SUFFIX = /(VMAX|VSTAR|V-UNION|GX|EX|ex|V|BREAK)$/i;

function distance(a: string, b: string) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

/** El Pokémon cuyo nombre en katakana más se parece (al menos 70%), o null. */
function species(core: string): string | null {
  const t = table();
  const exact = t.get(core);
  if (exact) return exact;
  if (core.length < 3) return null;
  let best: string | null = null, bestS = 0.7;
  for (const [ja, en] of t) {
    if (Math.abs(ja.length - core.length) > 2) continue;
    const s = 1 - distance(core, ja) / Math.max(core.length, ja.length);
    if (s > bestS) { bestS = s; best = en; }
  }
  return best;
}

/** ¿Trae suficiente kana como para ser japonés? */
export const isKana = (s: string) => (s.match(/[ぁ-ヿ]/g) ?? []).length >= 2;

/** Traduce un título japonés de Pokémon al nombre en inglés de la carta; null si no parece un Pokémon. */
export function pokemonFromJapanese(text: string): string | null {
  const raw = text.normalize("NFKC").replace(/\s+/g, "");
  const suffix = raw.match(SUFFIX)?.[1] ?? "";
  const body = raw.slice(0, raw.length - suffix.length);
  const parts = body.split(/[&＆]/);
  if (parts.length > 2) return null;
  const out: string[] = [];
  for (const part of parts) {
    let core = kata(part), owner = "", prefix = "";
    const pos = core.match(/^(.+?)ノ(.+)$/);
    if (pos && TRAINERS[pos[1]]) { owner = `${TRAINERS[pos[1]]}'s `; core = pos[2]; }
    for (const [ja, en] of PREFIX) if (core.startsWith(ja) && core.length > ja.length + 1) { prefix = `${en} `; core = core.slice(ja.length); break; }
    const en = species(core.replace(/[^゠-ヿ]/g, ""));
    if (!en) return null;
    out.push(owner + prefix + en);
  }
  return out.join(" & ") + (suffix ? ` ${suffix}` : "");
}
