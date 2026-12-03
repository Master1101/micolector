// Nombres en letras latinas para cartas y sets que solo existen en japonés (regla del proyecto: sin escritura japonesa).
// Usa lecturas de diccionario (kuromoji): los nombres propios pueden salir con otra lectura, pero siempre legibles.
import Kuroshiro from "kuroshiro";
import Analyzer from "kuroshiro-analyzer-kuromoji";

export const JAPANESE = /[぀-ヿ㐀-鿿ｦ-ﾟ]/;

type Converter = { convert: (s: string, o: object) => Promise<string> };
let ready: Promise<Converter> | null = null;
function converter() {
  ready ??= (async () => {
    const K = ((Kuroshiro as { default?: unknown }).default ?? Kuroshiro) as new () => Converter & { init: (a: unknown) => Promise<void> };
    const A = ((Analyzer as { default?: unknown }).default ?? Analyzer) as new () => unknown;
    const k = new K();
    await k.init(new A());
    return k;
  })();
  return ready;
}

// Palabras de producto que tienen nombre oficial en inglés.
const WORDS: [RegExp, string][] = [
  [/プロモーションカード/g, "Promotion Card "], [/限定商品収録カード/g, "Limited Product Cards "],
  [/ブースターパック/g, "Booster Pack "], [/エクストラブースター/g, "Extra Booster "], [/プレミアムブースター/g, "Premium Booster "],
  [/スタートデッキ|スターターデッキ/g, "Starter Deck "], [/テーマブースター/g, "Theme Booster "], [/ファミリーデッキセット/g, "Family Deck Set "],
];

/** "扇 要" -> "Ogi Yo"; texto sin japonés queda igual. */
export async function romanize(text: string) {
  if (!JAPANESE.test(text)) return text;
  let t = text.replace(/　/g, " ");
  for (const [re, en] of WORDS) t = t.replace(re, en);
  t = t.replace(/\s+/g, " ").trim();
  if (!JAPANESE.test(t)) return t;
  const k = await converter();
  const out = await k.convert(t, { to: "romaji", mode: "spaced", romajiSystem: "passport" });
  return out
    // Lo que el diccionario no sabe leer se quita en vez de dejarlo en japonés.
    .replace(new RegExp(JAPANESE.source, "g"), "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ").trim()
    .replace(/(^|[\s\-(/「『])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase())
    .replace(/ (No|Wo|Ni|To|Ga|Wa|De|Ya) (?=\S)/g, (m) => m.toLowerCase());
}
