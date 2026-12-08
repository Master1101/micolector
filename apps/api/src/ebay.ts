// Precio de las últimas 3 ventas en eBay (mediana). Lectura para la app (solo nuestra BD) y el lector de la página de
// vendidas de eBay que usa el trabajo programado. Si eBay bloquea o pide verificación, nos detenemos: no se evade.
import { pool } from "./db.js";

/** Días para volver a buscar precios ya consultados. */
export const STALE_DAYS = 20;
export const SALES = 3;

export interface Sale { price: number; date: string | null; title: string; src?: "pc" }

const MONTHS: Record<string, number> = { jan: 1, ene: 1, feb: 2, mar: 3, apr: 4, abr: 4, may: 5, jun: 6, jul: 7, aug: 8, ago: 8, sep: 9, set: 9, oct: 10, nov: 11, dec: 12, dic: 12 };
/** Fecha de una venta como "AAAA-MM-DD": PriceCharting ya la trae así; eBay "Dec 3, 2025" o "3 dic 2025". */
export function saleDay(date: string | null | undefined): string | null {
  if (!date) return null;
  const iso = date.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const t = date.toLowerCase().replace(/\./g, "");
  const y = t.match(/\b(20\d{2})\b/)?.[1];
  const mon = Object.keys(MONTHS).find((m) => new RegExp(`\\b${m}`).test(t));
  const d = t.replace(/\b20\d{2}\b/, "").match(/\b(\d{1,2})\b/)?.[1];
  if (!y || !mon || !d) return null;
  return `${y}-${String(MONTHS[mon]).padStart(2, "0")}-${d.padStart(2, "0")}`;
}

/**
 * Junta ventas de eBay y de PriceCharting (que también son de eBay): sin repetir la misma venta (mismo día y precio),
 * las más recientes primero, hasta 10. Las nuevas ganan si se repiten.
 */
export function mergeSales(fresh: Sale[], old: Sale[]): Sale[] {
  const seen = new Set<string>();
  const out: Sale[] = [];
  for (const s of [...fresh, ...old]) {
    const day = saleDay(s.date);
    const key = `${day ?? s.title}|${Math.round(s.price)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
  }
  const ord = (s: Sale) => saleDay(s.date) ?? "";
  return out.map((s, i) => [s, i] as const).sort((a, b) => ord(b[0]).localeCompare(ord(a[0])) || a[1] - b[1]).map(([s]) => s).slice(0, 10);
}

export type Lang = "en" | "jp";
/** '' = sin certificar; 'psa10', 'psa9'... = certificada por PSA con ese grado (solo PSA). */
export type Grade = "" | `psa${number}`;

/** Grado de una variante del portafolio ("PSA 10" -> 'psa10'), '' si no es certificada o null si no es válida. */
export function gradeOf(subType: string): Grade | null {
  if (!/^psa/i.test(subType.trim())) return "";
  const m = subType.trim().match(/^PSA\s?(10|[1-9])$/i);
  return m ? (`psa${m[1]}` as Grade) : null;
}
/** 'psa10' -> "PSA 10". */
export const gradeLabel = (g: Grade) => (g ? `PSA ${g.slice(3)}` : "");
/** Juegos sin TCGplayer (lista oficial japonesa): su precio principal es la mediana de eBay. */
export const EBAY_PRICED_GAMES = new Set([1063, 1068, 1080, 1081, 1086, 1101, 1102, 1103, 1104, 1105, 1106, 1107]);
/** Kayou en inglés (sync/kayou.ts): no están en TCGplayer, así que su precio sale solo de las ventas de eBay. */
export const KAYOU_GAMES = new Set([1101, 1102, 1103, 1104, 1105, 1106, 1107]);

/** Código impreso de una carta Kayou ("NRSA01-SSR-021L3", "MJO1-R-020"): set, rareza y número. Pide la rareza solo con
 *  letras entre guiones, así no se confunde con los números de otros juegos (OP18-001, UA01ST/CGH-1-001). */
export function kayouParts(number: string | null | undefined) {
  const m = number?.match(/^([A-Z0-9]+)-([A-Z◇※]+)-(\d+)([A-Z]\d*)?$/i);
  return m ? { set: m[1], rarity: m[2], n: Number(m[3]) } : null;
}

/** Pokémon (Japón) y los juegos japoneses de lista oficial (10xx): sus cartas siempre son la versión japonesa. */
export const JP_ONLY_GAMES = new Set([85, 1063, 1068, 1080, 1081, 1086]);
/** Juegos con versión japonesa propia: la ficha también muestra las ventas en eBay de la versión japonesa. */
export const JP_GAMES = new Set([1, 2, 16, 20, 27, 63, 68, 73, 80, 81, 85, 86, 1063, 1068, 1080, 1081, 1086]);

/** Qué idioma de eBay toca a la carta de un juego, o null si ese juego no tiene versión japonesa. */
export function langFor(gameId: number, wanted: Lang): Lang | null {
  if (JP_ONLY_GAMES.has(gameId)) return "jp";
  if (wanted === "jp" && !JP_GAMES.has(gameId)) return null;
  return wanted;
}

// Fuera de la búsqueda: certificadas, lotes y falsas. En inglés también se quitan las japonesas.
const EXCLUDE = ["psa", "bgs", "cgc", "sgc", "pcg", "graded", "lot", "proxy", "custom"];
// Certificadas: fuera las de otras casas (BGS, CGC...).
const EXCLUDE_GRADED = ["bgs", "cgc", "sgc", "pcg", "beckett", "lot", "proxy", "custom"];
const JP_WORDS = /\b(japan|japanese|jpn|jp|japon[eé]s)\b|japon[eé]s|日本/i;

// Versiones de una misma carta que comparten número (One Piece, Fusion World...) y valen muy distinto:
// [en el nombre de TCGplayer, en el título de eBay]. La reimpresión se reconoce por el set (Premium Booster / The Best).
const ALT: [RegExp, RegExp] = [/alternate art|parallel|alt art/i, /\balt(ernate)?\.?\s?art\b|\bparallel\b|\bAA\b/i];
const SPECIAL: [RegExp, RegExp][] = [
  [/manga/i, /\bmanga\b/i],
  [/wanted/i, /\bwanted\b/i],
  [/\bSP\b|special/i, /\bSP\b|\bspecial\b/i],
  // Premios de torneo ("Ultimate Battle ... Winner", "Championship Finals"): valen cientos de dólares y comparten número.
  [/ultimate battle|winner|championship|finals|tournament|prize/i, /\bultimate\s*battle\b|\bwinner\b|\bchampionship\b|\bfinals?\b|\btournament\b|\bprize\b/i],
  [/\bjudge\b/i, /\bjudge\b/i],
];
const REPRINT_SET = /premium booster|the best|\bPRB|celebration|classic collection/i;
const REPRINT_TITLE = /\bPRB-?\d*|premium booster|the best|\bPB\b|anniversary|celebration|classic collection/i;

/** ¿El título trae el número de la carta? ("FB01-037" acepta "FB01 037"; "002/103" acepta "2/103"). */
export function hasNumber(title: string, number: string) {
  const parts = number.split(/[^a-z0-9]+/i).filter(Boolean);
  if (parts.length === 0) return true;
  const re = parts.map((p) => (/^\d+$/.test(p) ? `0*${Number(p)}` : p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join("[^a-z0-9]{0,2}");
  return new RegExp(`(^|[^a-z0-9])${re}($|[^a-z0-9])`, "i").test(title);
}

/** ¿El título es de la misma versión que la carta? Normal con normal, alterna con alterna, reimpresión con reimpresión. */
export function sameVariant(cardName: string, title: string, setName = "") {
  // La versión de aniversario ("1st Anniversary Event Winner") no es reimpresión: ahí "anniversary" no cuenta como tal.
  const forReprint = /anniversary/i.test(cardName) ? title.replace(/\d*(st|nd|rd|th)?\s*anniv(ersary)?\.?/gi, " ") : title;
  if (REPRINT_SET.test(setName) !== REPRINT_TITLE.test(forReprint)) return false;
  // Lo de un evento de lanzamiento no es la carta normal del set.
  if (!/release/i.test(`${cardName} ${setName}`) && /\brelease\s*event\b/i.test(title)) return false;
  if (!eventWords(cardName, setName).every((w) => new RegExp(`\\b${w}`, "i").test(title))) return false;
  const specials = SPECIAL.filter(([inName]) => inName.test(cardName));
  if (SPECIAL.some(([inName, inTitle]) => inName.test(cardName) !== inTitle.test(title))) return false;
  // Las manga, wanted y SP también se anuncian como "alt art": ahí no se revisa.
  return specials.length > 0 || ALT[0].test(cardName) === ALT[1].test(title);
}

/** Etiquetas de torneo, evento o pack especial: "(1st Anniversary Event Winner)", "(Tournament Pack -Winner- 06)", "(Store Judge)".
 *  Comparten número con la carta normal y valen muy distinto, así que van completas en la búsqueda de eBay. */
const EVENT_TAG = /event|tournament|championship|champion|winner|finalist|regional|finals?\b|prize|judge|store|release|anniversary|promo|pack\b|ultimate battle|celebration|staff|participation|place\b|limited|selection|campaign|top\s?\d/i;
/** Palabras de esas etiquetas que no distinguen la versión (los vendedores casi nunca las ponen). */
const EVENT_STOP = new Set(["pack", "event", "cards", "card", "ver", "version", "vol", "the", "of", "and", "promo", "special", "edition"]);

/** Etiquetas de evento de la carta, sin paréntesis. Las cartas de un set "... Release Event Cards" llevan "Release Event". */
export function eventTags(name: string, setName = ""): string[] {
  const tags = [...name.matchAll(/\(([^()]*)\)/g)].map((m) => m[1].trim()).filter((t) => EVENT_TAG.test(t) && !ALT[0].test(t));
  if (/release event/i.test(setName) && !tags.some((t) => /release/i.test(t))) tags.push("Release Event");
  return tags;
}

/** Texto de las etiquetas para la búsqueda: "Tournament Pack -Winner- 06" -> "Tournament Pack Winner 06"; sin años ("2024-2025", "26-27"). */
export function eventQuery(name: string, setName = ""): string[] {
  return eventTags(name, setName)
    .map((t) => t.replace(/\b\d{2,4}\s?-\s?\d{2,4}\b|\b(19|20)\d{2}\b/g, " ").replace(/[^\p{L}\p{N}.]+/gu, " ").replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

/** Palabras de esas etiquetas que el título de la venta debe traer: "anniversary", "winner", "tournament", "store", "judge"... */
export function eventWords(name: string, setName = ""): string[] {
  const out = eventTags(name, setName).flatMap((t) => t.toLowerCase().split(/[^a-z0-9]+/))
    .filter((w) => w.length >= 4 && !/\d/.test(w) && !EVENT_STOP.has(w));
  return [...new Set(out)];
}

/** Palabras de la versión especial de la carta que van en la búsqueda de eBay (vienen en su nombre, casi siempre entre paréntesis):
 *  alterna, manga, judge, energy marker dorado, campeonatos, etc. Así no salen las ventas de la versión normal. */
export function variantWords(name: string, opts: { altArt?: boolean } = {}) {
  const n = name.toLowerCase();
  const out: string[] = [];
  const add = (re: RegExp, word: string) => { if (re.test(n) && !out.includes(word)) out.push(word); };
  if (opts.altArt !== false) add(/alternate art|alt\.? art|parallel/, "Alternate Art");
  add(/\bmanga\b/, "Manga");
  add(/\bwanted\b/, "Wanted");
  add(/\bsp\b|special card/, "SP");
  add(/\bjudge\b/, "Judge");
  add(/\bgold(en)?\b/, "Gold");
  add(/energy marker/, "Energy Marker");
  add(/championship/, "Championship");
  add(/\bwinner\b/, "Winner");
  add(/pre-?release/, "Pre-Release");
  add(/treasure/, "Treasure");
  add(/textured/, "Textured");
  add(/full art/, "Full Art");
  add(/serial|numbered/, "Serial");
  add(/\bstamp(ed)?\b/, "Stamped");
  // Lo que ya está en el nombre sin paréntesis ("Gold Dragon") no se repite.
  const plain = n.replace(/\([^()]*\)/g, " ");
  return out.filter((w) => !plain.includes(w.toLowerCase()));
}

/** Nombre para buscar: sin paréntesis (también anidados), sin el número pegado ("Goku Black - FB01-037") y sin guiones sueltos. */
export function cleanName(name: string, number: string | null) {
  let n = name;
  while (/\([^()]*\)/.test(n)) n = n.replace(/\([^()]*\)/g, " ");
  n = n.replace(/[()]/g, " ");
  if (number && number.length >= 3) n = n.split(new RegExp(number.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i")).join(" ");
  n = n.replace(/\s+-\s+[\w/-]*\d[\w/-]*\s*$/, " ").replace(/\s+-\s*$/, " ").replace(/\s+-\s+(?=\S+$)/, " ");
  return n.replace(/\s+/g, " ").replace(/\s+-$/, "").trim();
}

/** Texto de búsqueda: nombre sin paréntesis ni " - número" + número (o el set), "japanese" si es la versión japonesa. */
export function ebayQuery(name: string, number: string | null, setName: string, lang: Lang = "en", grade: Grade = "") {
  const k = kayouParts(number);
  if (k) {
    // Kayou: nombre, rareza y número ("Kayou Naruto Uzumaki SSR 21"); el código del set casi nunca va en el título.
    const w = ["Kayou", cleanName(name, null).replace(/\s*\d+\/\d+$/, ""), k.rarity.replace(/[^A-Za-z]/g, ""), String(k.n)];
    if (grade) w.push(gradeLabel(grade));
    w.push(...(grade ? EXCLUDE_GRADED : EXCLUDE).map((x) => `-${x}`), "-japanese", "-chinese");
    return w.filter(Boolean).join(" ");
  }
  const clean = cleanName(name, number);
  // La alterna no se pide aquí: en eBay también se anuncia como "AA" o "Parallel"; el filtro de títulos la separa.
  // Torneos, eventos y packs especiales: la etiqueta completa ("1st Anniversary Event Winner"); lo demás, sus palabras clave.
  const events = eventQuery(name, setName);
  const joined = events.join(" ").toLowerCase();
  const words = [clean, ...events, ...variantWords(name, { altArt: false }).filter((w) => !joined.includes(w.toLowerCase())), number || setName];
  if (grade) words.push(gradeLabel(grade));
  if (lang === "jp") words.push("japanese");
  words.push(...(grade ? EXCLUDE_GRADED : EXCLUDE).map((w) => `-${w}`));
  if (lang === "en") words.push("-japanese", "-japan");
  return words.join(" ");
}

/** ¿La venta sí es de la carta que buscamos? eBay a veces ignora las palabras excluidas, así que revisamos el título. */
export function keepSale(title: string, lang: Lang, cardName?: string, setName?: string, number?: string | null, grade: Grade = "") {
  const k = kayouParts(number);
  if (k) {
    // Kayou: la venta debe decir Kayou (o su juego) y traer la rareza y el número de la carta; sin comparar la versión por nombre.
    if (!/kayou/i.test(title)) return false;
    if (k.rarity && !new RegExp(`(^|[^A-Za-z])${k.rarity.replace(/[^A-Za-z]/g, "")}($|[^A-Za-z])`, "i").test(title)) return false;
    if (!hasNumber(title, String(k.n))) return false;
    cardName = undefined;
    number = null;
  }
  if (cardName && !sameVariant(cardName, title, setName)) return false;
  // Si la carta tiene un número claro (FB01-037, 4/102), la venta debe traerlo: fuera lotes de set y otras cartas.
  if (number && (number.length >= 3 || /[^a-z0-9]/i.test(number)) && !hasNumber(title, number)) return false;
  if (grade) {
    // Solo PSA con ese grado exacto ("PSA 10", "PSA10", "PSA GEM MINT 10"), sin otras casas ni lotes.
    const n = grade.slice(3);
    if (!new RegExp(`\\bPSA\\s?(?:(?:gem\\s)?mint\\s|nm-mt\\s|nm\\s|ex-mt\\s)?${n}(?![0-9.])`, "i").test(title)) return false;
    if (/\b(bgs|cgc|sgc|pcg|beckett|tag\s?\d+|ace\s?\d+|lot|proxy|custom|(?<![/\d-])\d+\s?cards?|set of \d+)\b/i.test(title)) return false;
    return lang === "jp" ? JP_WORDS.test(title) : !JP_WORDS.test(title);
  }
  // Certificadas (PSA, TAG 9, ACE 10...) y lotes ("10 Cards", "3 set", "set of 4").
  if (new RegExp(`\\b(${EXCLUDE.join("|")}|beckett|tag\\s?\\d+|ace\\s?\\d+|(?<![/\\d-])\\d+\\s?cards?|\\d+\\s?set|set of \\d+|x\\s?[2-9]|[2-9]\\s?x)\\b`, "i").test(title)) return false;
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

/** Precio en pesos como lo muestra eBay desde México ("MXN $2 059.34"), o null. */
export function parseMxn(text: string): number | null {
  if (/\bto\b|\ba\b/i.test(text)) return null;
  const m = text.replace(/\u00a0/g, " ").match(/^MXN\s*\$\s?([\d ,]+(?:\.\d{1,2})?)$/);
  if (!m) return null;
  const v = Number(m[1].replace(/[ ,]/g, ""));
  return Number.isFinite(v) && v > 0 ? v : null;
}

/** ¿La página es una verificación o un bloqueo en vez de resultados? */
export function isChallenge(html: string, finalUrl = "") {
  // eBay manda a iniciar sesión para ver vendidas: lo tratamos como bloqueo y nos detenemos.
  if (/signin\.ebay\./i.test(finalUrl)) return true;
  return /splashui\/challenge|Pardon Our Interruption|captcha/i.test(html) && !/srp-results/.test(html);
}

/** Una venta a partir del texto de su tarjeta (título, precio, leyenda "Sold/Vendido ..."), en dólares, o null. */
export function saleFromParts(rawTitle: string, priceText: string, caption: string, mxnPerUsd?: number | null): Sale | null {
  const title = rawTitle.replace(/^New Listing\s*/i, "").replace(/(Opens in a new window or tab|Se abre en una ventana nueva)$/i, "").replace(/\s+/g, " ").trim();
  if (!title || /^Shop on eBay$/i.test(title)) return null;
  const mxn = mxnPerUsd ? parseMxn(priceText.trim()) : null;
  const price = parseUsd(priceText.trim()) ?? (mxn != null ? Math.round((mxn / mxnPerUsd!) * 100) / 100 : null);
  if (price == null) return null;
  const d = caption.trim().match(/(?:Sold|Vendido)\s+(.+)$/i);
  return { price, date: d ? d[1].trim() : null, title: title.slice(0, 160) };
}

/** Lee las ventas de la página de vendidas (diseños s-card y s-item), en el orden en que aparecen, en dólares.
 *  Con la cuenta en México eBay muestra pesos y "Vendido": con mxnPerUsd se convierten; sin él se ignoran. */
export function parseSold(html: string, mxnPerUsd?: number | null): Sale[] {
  const chunks = html.split(/<li\b(?=[^>]*class="[^"]*\bs-(?:card|item)\b)/i).slice(1);
  const out: Sale[] = [];
  for (const chunk of chunks) {
    const sale = saleFromParts(
      textOf(chunk, ["s-card__title", "s-item__title"]),
      textOf(chunk, ["s-card__price", "s-item__price"]),
      textOf(chunk, ["s-card__caption", "s-item__caption", "s-item__title--tag", "POSITIVE"]),
      mxnPerUsd,
    );
    if (sale) out.push(sale);
  }
  return out;
}

/** Precio de las últimas 3 ventas: la mediana, para que una venta mal etiquetada (una alterna sin decirlo) no lo mueva.
 *  Con 2 ventas es su promedio. */
export function average(sales: Sale[]) {
  const top = sales.slice(0, SALES).map((s) => s.price).sort((a, b) => a - b);
  if (top.length === 0) return null;
  const mid = top.length % 2 ? top[(top.length - 1) / 2] : (top[top.length / 2 - 1] + top[top.length / 2]) / 2;
  return Math.round(mid * 100) / 100;
}

/** Para la ficha: lo guardado, y si no hay o ya es viejo, pide la carta para la próxima vuelta del trabajo. */
/** null = la carta no existe; "no_jp" = el juego no tiene versión japonesa. */
export async function getEbay(productId: number, wanted: Lang | "both" = "en") {
  const game = await pool.query<{ game_id: number }>("select game_id from products where id = $1", [productId]);
  if (!game.rows[0]) return null;
  if (wanted === "both") {
    const langs: Lang[] = JP_ONLY_GAMES.has(game.rows[0].game_id) ? ["jp"] : JP_GAMES.has(game.rows[0].game_id) ? ["en", "jp"] : ["en"];
    for (const lang of langs) await pool.query(
      `insert into ebay_sales (product_id, lang, grade, priority) values ($1, $2, '', 1)
       on conflict (product_id, lang, grade) do update set requested_at = now(), priority = least(ebay_sales.priority, 1)`,
      [productId, lang],
    );
    const { rows } = await pool.query<{ lang: Lang; status: string; avg: number | null; sales: Sale[]; fetched_at: string | null; query: string | null }>(
      `select lang, status, avg_price::float8 as avg, sales, fetched_at, query from ebay_sales
       where product_id = $1 and lang = any($2::text[]) and grade = ''`, [productId, langs]);
    const sales = mergeSales(rows.flatMap((r) => r.sales ?? []), []).slice(0, SALES);
    const latest = rows.map((r) => r.fetched_at).filter(Boolean).sort().at(-1) ?? null;
    return { lang: "both" as const, status: sales.length ? "ok" : rows.some((r) => r.status === "none") ? "none" : "pending",
      avg: average(sales), sales, fetched_at: latest, query: rows.find((r) => r.query)?.query ?? null };
  }
  const lang = langFor(game.rows[0].game_id, wanted);
  if (!lang) return "no_jp" as const;
  const { rows } = await pool.query(
    `insert into ebay_sales (product_id, lang, grade, priority) values ($1, $2, '', 1)
     on conflict (product_id, lang, grade) do update set requested_at = now(), priority = least(ebay_sales.priority, 1)
     returning status, avg_price::float8 as avg, sales, fetched_at, query`,
    [productId, lang],
  );
  const r = rows[0];
  return { lang, status: r.status as string, avg: r.avg as number | null, sales: (r.sales as Sale[]).slice(0, SALES), fetched_at: r.fetched_at, query: r.query };
}

/** Grados que se piden solos al abrir la ficha; los demás se piden al guardar la carta así en un portafolio. */
export const VIEW_GRADES: Grade[] = ["psa10"];

/** Para el cuadro "Gradeadas (PSA)" de la ficha: lo guardado de cada grado, y pide PSA 10 si falta o es viejo. */
export async function getGraded(productId: number, wanted?: Grade) {
  const game = await pool.query<{ game_id: number }>("select game_id from products where id = $1", [productId]);
  if (!game.rows[0]) return null;
  const lang = langFor(game.rows[0].game_id, "en")!;
  await pool.query(
    `insert into ebay_sales (product_id, lang, grade, priority) select $1, $2, g, 1 from unnest($3::text[]) g
     on conflict (product_id, lang, grade) do update set requested_at = now(), priority = least(ebay_sales.priority, 1)`,
    [productId, lang, wanted && !VIEW_GRADES.includes(wanted) ? [...VIEW_GRADES, wanted] : VIEW_GRADES],
  );
  const { rows } = await pool.query(
    `select grade, status, avg_price::float8 as avg, sales, fetched_at, query from ebay_sales
     where product_id = $1 and lang = $2 and grade <> ''
     order by substr(grade, 4)::int desc`,
    [productId, lang],
  );
  return {
    lang,
      grades: await Promise.all(rows.map(async (r) => {
        const label = gradeLabel(r.grade as Grade);
        const { rows: prices } = await pool.query<{ source: string; market: number | null }>(
          `select source, market::float8 as market from prices_current
           where product_id = $1 and sub_type = $2 and source in ('ebay', 'pricecharting') and market is not null
           order by updated_at desc, case source when 'ebay' then 0 else 1 end limit 1`, [productId, label]);
        const current = prices[0];
        return {
          grade: r.grade as Grade, label, status: r.status as string,
          avg: current?.market ?? r.avg as number | null,
          sales: (r.sales as Sale[]).slice(0, SALES), fetched_at: r.fetched_at,
          source: current?.source ?? (r.query === "pricecharting" ? "pricecharting" : "ebay"),
        };
      })),
  };
}
