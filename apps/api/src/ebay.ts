// Promedio de las últimas 3 ventas en eBay. Lectura para la app (solo nuestra BD) y el lector de la página de
// vendidas de eBay que usa el trabajo programado. Si eBay bloquea o pide verificación, nos detenemos: no se evade.
import { pool } from "./db.js";

export const STALE_DAYS = 7;
export const SALES = 3;

export interface Sale { price: number; date: string | null; title: string }

export type Lang = "en" | "jp";

/** Pokémon (Japón): sus cartas siempre son la versión japonesa. */
export const JP_ONLY_GAMES = new Set([85]);
/** Juegos con versión japonesa propia: la ficha también muestra las ventas en eBay de la versión japonesa. */
export const JP_GAMES = new Set([1, 2, 16, 20, 27, 63, 68, 73, 80, 81, 85, 86]);

/** Qué idioma de eBay toca a la carta de un juego, o null si ese juego no tiene versión japonesa. */
export function langFor(gameId: number, wanted: Lang): Lang | null {
  if (JP_ONLY_GAMES.has(gameId)) return "jp";
  if (wanted === "jp" && !JP_GAMES.has(gameId)) return null;
  return wanted;
}

// Fuera de la búsqueda: certificadas, lotes y falsas. En inglés también se quitan las japonesas.
const EXCLUDE = ["psa", "bgs", "cgc", "sgc", "pcg", "graded", "lot", "proxy", "custom"];
const JP_WORDS = /\b(japan|japanese|jpn|jp|japon[eé]s)\b|japon[eé]s|日本/i;

// Versiones de una misma carta que comparten número (One Piece, Fusion World...): la normal y la alterna valen muy distinto.
const VARIANTS: [RegExp, RegExp][] = [
  [/alternate art|parallel|alt art/i, /\balt(ernate)?\.?\s?art\b|\bparallel\b|\bAA\b/i],
  [/manga/i, /\bmanga\b/i],
  [/wanted/i, /\bwanted\b/i],
];

/** ¿El título es de la misma versión que la carta? (alterna con alterna, normal sin ninguna marca de alterna). */
export function sameVariant(cardName: string, title: string) {
  const need = VARIANTS.filter(([inName]) => inName.test(cardName));
  if (need.length) return need.every(([, inTitle]) => inTitle.test(title));
  return !VARIANTS.some(([, inTitle]) => inTitle.test(title));
}

/** Texto de búsqueda: nombre sin paréntesis ni " - número" + número (o el set), "japanese" si es la versión japonesa. */
export function ebayQuery(name: string, number: string | null, setName: string, lang: Lang = "en") {
  const clean = name.replace(/\s*\(.*?\)\s*/g, " ").replace(/\s+-\s+[\w/-]+$/, "").replace(/\s+/g, " ").trim();
  const words = [clean, number || setName];
  if (lang === "jp") words.push("japanese");
  words.push(...EXCLUDE.map((w) => `-${w}`));
  if (lang === "en") words.push("-japanese", "-japan");
  return words.join(" ");
}

/** ¿La venta sí es de la carta que buscamos? eBay a veces ignora las palabras excluidas, así que revisamos el título. */
export function keepSale(title: string, lang: Lang, cardName?: string) {
  if (cardName && !sameVariant(cardName, title)) return false;
  if (new RegExp(`\\b(${EXCLUDE.join("|")}|beckett|ace\\s?\\d+|\\d+\\s?cards)\\b`, "i").test(title)) return false;
  return lang === "jp" ? JP_WORDS.test(title) : !JP_WORDS.test(title);
}

export function soldUrl(query: string) {
  const p = new URLSearchParams({ _nkw: query, LH_Sold: "1", LH_Complete: "1", _ipg: "60", _sop: "13" });
  return `https://www.ebay.com/sch/i.html?${p}`;
}

const strip = (h: string) =>
  h.replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();

/** Texto del primer elemento cuya clase contiene alguno de los nombres. */
function textOf(chunk: string, classes: string[]) {
  for (const c of classes) {
    const m = chunk.match(new RegExp(`<([a-z0-9]+)[^>]*class="[^"]*\\b${c}\\b[^"]*"[^>]*>([\\s\\S]*?)</\\1>`, "i"));
    if (m) return strip(m[2]);
  }
  return "";
}

/** Precio en dólares de EE. UU. ("$1,234.56"). Rangos ("$5.00 to $9.00") u otras monedas no cuentan. */
export function parseUsd(text: string): number | null {
  if (/\bto\b|\ba\b/i.test(text)) return null;
  const m = text.match(/^(?:US\s*)?\$\s?([\d,]+(?:\.\d{1,2})?)$/);
  if (!m) return null;
  const v = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(v) && v > 0 ? v : null;
}

/** ¿La página es una verificación o un bloqueo en vez de resultados? */
export function isChallenge(html: string, finalUrl = "") {
  // eBay manda a iniciar sesión para ver vendidas: lo tratamos como bloqueo y nos detenemos.
  if (/signin\.ebay\./i.test(finalUrl)) return true;
  return /splashui\/challenge|Pardon Our Interruption|captcha/i.test(html) && !/srp-results/.test(html);
}

/** Lee las ventas de la página de vendidas (diseños s-card y s-item), en el orden en que aparecen. */
export function parseSold(html: string): Sale[] {
  const chunks = html.split(/<li\b(?=[^>]*class="[^"]*\bs-(?:card|item)\b)/i).slice(1);
  const out: Sale[] = [];
  for (const chunk of chunks) {
    const title = textOf(chunk, ["s-card__title", "s-item__title"]).replace(/^New Listing\s*/i, "").replace(/Opens in a new window or tab$/i, "").trim();
    if (!title || /^Shop on eBay$/i.test(title)) continue;
    const price = parseUsd(textOf(chunk, ["s-card__price", "s-item__price"]));
    if (price == null) continue;
    const caption = textOf(chunk, ["s-card__caption", "s-item__caption", "s-item__title--tag", "POSITIVE"]);
    const d = caption.match(/Sold\s+(.+)$/i);
    out.push({ price, date: d ? d[1].trim() : null, title: title.slice(0, 160) });
  }
  return out;
}

export function average(sales: Sale[]) {
  const top = sales.slice(0, SALES);
  if (top.length === 0) return null;
  return Math.round((top.reduce((a, s) => a + s.price, 0) / top.length) * 100) / 100;
}

/** Para la ficha: lo guardado, y si no hay o ya es viejo, pide la carta para la próxima vuelta del trabajo. */
/** null = la carta no existe; "no_jp" = el juego no tiene versión japonesa. */
export async function getEbay(productId: number, wanted: Lang = "en") {
  const game = await pool.query<{ game_id: number }>("select game_id from products where id = $1", [productId]);
  if (!game.rows[0]) return null;
  const lang = langFor(game.rows[0].game_id, wanted);
  if (!lang) return "no_jp" as const;
  const { rows } = await pool.query(
    `insert into ebay_sales (product_id, lang) values ($1, $2)
     on conflict (product_id, lang) do update set requested_at = now()
     returning status, avg_price::float8 as avg, sales, fetched_at, query`,
    [productId, lang],
  );
  const r = rows[0];
  return { lang, status: r.status as string, avg: r.avg as number | null, sales: (r.sales as Sale[]).slice(0, SALES), fetched_at: r.fetched_at, query: r.query };
}
