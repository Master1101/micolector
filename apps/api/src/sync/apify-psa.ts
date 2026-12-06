// Ventas de eBay de cartas certificadas PSA que llegan de un dataset de Apify (actor de vendidas de eBay).
// Cada venta se empata con una carta nuestra por número + versión + idioma, y por carta y grado se guarda lo mismo
// que guarda la extensión de eBay (ebay_sales + precio "PSA 10" en prices_current). Lo que no empata seguro se salta.
// El dataset es dato externo: solo se leen sus campos (título, precio, fecha), nunca se ejecuta nada de él.
import { pool } from "../db.js";
import { type Grade, hasNumber, keepSale, type Lang, type Sale } from "../ebay.js";
import { saveResult } from "./ebay-queue.js";

export interface ApifyItem {
  title?: unknown; soldPrice?: unknown; soldCurrency?: unknown; endedAt?: unknown; itemId?: unknown; keyword?: unknown;
}

/** Juego en inglés (TCGplayer) y su versión japonesa (lista oficial o TCGplayer Japón) según el texto de la venta. */
const GAMES: [RegExp, number, number | null][] = [
  [/fusion world/i, 80, 1080],
  [/one piece/i, 68, 1068],
  [/union arena/i, 81, 1081],
  [/digimon/i, 63, 1063],
  [/gundam/i, 86, 1086],
  [/pok[eé]mon/i, 3, 85],
];

/** Juegos (inglés, japonés) de una venta, por su palabra clave de búsqueda o su título. */
export function gamesFor(item: ApifyItem): [number, number | null] | null {
  const text = `${typeof item.keyword === "string" ? item.keyword : ""} ${typeof item.title === "string" ? item.title : ""}`;
  const g = GAMES.find(([re]) => re.test(text));
  return g ? [g[1], g[2]] : null;
}

/** Sellado, preventa o lotes: no son el precio de una carta suelta. */
const NOT_SINGLE = /\b(booster\s*box|box|sealed|case|display|pre-?sale|pre-?order|lot|bundle|playset|w\/)\b|\[pre-?sale\]/i;

const OTHER_LANG = /\b(chinese|s-chinese|t-chinese|korean|indonesian|thai|french|german|italian|spanish|portuguese)\b/i;

/**
 * Grado de la venta: 'psa10'... si es PSA, '' si es carta suelta sin certificar, o null si no sirve
 * (otra casa certificadora, sellado, preventa, lote).
 */
export function gradeOfSale(title: string): Grade | null {
  // Otros idiomas (china, coreana...): no son ni la versión en inglés ni la japonesa.
  if (OTHER_LANG.test(title)) return null;
  if (/\b(bgs|cgc|sgc|pcg|beckett|graded|tag\s?\d+|ace\s?\d+)\b/i.test(title)) return null;
  const psa = gradeFromTitle(title);
  if (psa) return psa;
  if (/\bpsa\b/i.test(title) || NOT_SINGLE.test(title)) return null;
  return "";
}

/** Abreviaturas de los vendedores a palabras que entienden los filtros: [PAR] = paralela (alterna), JAP/JPN = japonesa. */
export function normalizeTitle(title: string) {
  return title
    .replace(/\[\s*PAR\s*\]|\bPAR\b|\bPARA\b/g, " Parallel ")
    .replace(/\bJ(AP|PN|P)\b|\[JP\]|\[JPN\]/gi, " Japanese ")
    .replace(/\s+/g, " ").trim();
}

/** Grado PSA del título ("PSA 10", "PSA10", "PSA GEM MINT 10"), o null si no es PSA o es de otra casa. */
export function gradeFromTitle(title: string): Grade | null {
  if (/\b(bgs|cgc|sgc|pcg|beckett|tag\s?\d+|ace\s?\d+)\b/i.test(title)) return null;
  const m = title.match(/\bPSA\s?(?:(?:gem\s)?mint\s|nm-mt\s|nm\s|ex-mt\s)?(10|[1-9])(?![0-9.])/i);
  return m ? (`psa${m[1]}` as Grade) : null;
}

/** Números de carta en el título: FB05-007, FS11-07, ST01-004, OP01-120, P-012, 4/102... en mayúsculas y sin "#". */
export function numbersIn(title: string): string[] {
  const out = new Set<string>();
  for (const m of title.matchAll(/(?:^|[^A-Z0-9])#?([A-Z]{1,5}\d{0,3}[A-Z]?)[-\s]?(\d{2,4})(?![0-9])/gi)) {
    if (!/\d/.test(m[1]) && m[1].length > 2 && !/^(P|PR|SP)$/i.test(m[1])) continue; // "PSA 10", "LOT 20"...
    if (/^(PSA|BGS|CGC|SGC|TAG|ACE|GEM|MINT)$/i.test(m[1])) continue;
    out.add(`${m[1].toUpperCase()}-${m[2]}`);
  }
  for (const m of title.matchAll(/(?:^|[^0-9])(\d{1,3})\/(\d{2,3})(?![0-9])/g)) out.add(`${m[1]}/${m[2]}`);
  return [...out];
}

/** Clave corta del número de una carta para buscarla cuando el título solo trae "#104" o "TG19":
 *  "104/108" -> "104", "ST29-001" -> "1", "TG19/TG30" -> "TG19", "SWSH050" -> "SWSH50". Igual que NUM_KEY_SQL. */
export function numKey(number: string) {
  const primary = number.split("/")[0].replace(/^.*-/, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return primary.replace(/^([A-Z]*)0*([0-9]+)$/, "$1$2");
}
const NUM_KEY_SQL = `regexp_replace(regexp_replace(upper(regexp_replace(split_part(p.number, '/', 1), '^.*-', '')), '[^A-Z0-9]', '', 'g'), '^([A-Z]*)0*([0-9]+)$', '\\1\\2')`;

/** Números sueltos del título, como los pone la etiqueta PSA: "#104", "SV11W #045", "#GG40" o códigos de galería
 *  y promos de Pokémon sin "#" ("TG19", "GG07", "SWSH050", "XY60"). Solo valen junto con el set en el título. */
export function looseKeysIn(title: string): string[] {
  const out = new Set<string>();
  for (const m of title.matchAll(/#\s?([A-Z]{0,5}\d{1,4})(?![0-9-])/gi)) out.add(numKey(m[1]));
  for (const m of title.matchAll(/(?:^|[^A-Z0-9])((?:TG|GG|RC|SWSH|XY|SM|BW|DP|SVP|SV)\d{1,3})(?![0-9A-Z])/gi)) out.add(numKey(m[1]));
  return [...out].filter((k) => /\d/.test(k));
}

/** Pokémon (inglés y Japón): rarezas y "alt art" de los vendedores que no son parte del nombre de la carta. */
const POKEMON = new Set([3, 85]);
const POKEMON_RARITY = /special\s+illus\w*\.?(\s+rare)?|special\s+art(\s+rare)?|\bS\.?I\.?R\b|\bSAR\b/gi;

export interface Candidate { id: number; game_id: number; name: string; number: string; set_name: string; set_code?: string | null }

const DBS = /dragon ball super|\bDBS\b/gi;
const SUPER_ALT = /\bsuper\s*(alt(ernate)?\.?\s?art|parallel|aa)\b|\bSAA\b|\bSPR\b/i;
const ALT_TAG = /alternate art|alt art|parallel/i;
const STOP = new Set(["the", "and", "of", "art", "card", "cards", "pack", "version", "foil", "holo", "set", "edition", "ver", "alternate", "super", "game", "booster", "dragon", "ball", "fusion", "world", "pattern"]);
const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !STOP.has(w) && !/^\d+$/.test(w));

/** Etiquetas de versión entre paréntesis. "(Tournament Pack 06)" pide "tournament" en el título; en las alternas
 *  ("(Bonus Pack Alternate Art)") las palabras extra solo suman, porque los vendedores casi siempre dicen solo "Alt Art". */
function tagWords(name: string) {
  const required: string[] = [], optional: string[] = [];
  for (const m of name.matchAll(/\(([^()]*)\)/g)) (ALT_TAG.test(m[1]) ? optional : required).push(...words(m[1]));
  return { required, optional };
}

/** Palabras del nombre base (sin versión ni número): "Son Gohan : Youth - FB05-054 (Alternate Art)" -> son, gohan, youth. */
const baseWords = (name: string) =>
  name.replace(/\([^()]*\)/g, " ").replace(/\s-\s.*$/, " ").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !/^\d+$/.test(w));

/** Quita del título el nombre del set ("Manga Booster 02"): si no, "manga" se confunde con la versión manga de la carta. */
function withoutSet(title: string, setName: string) {
  const esc = setName.replace(/^[A-Z0-9_-]+:\s*/, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s*");
  return title.replace(new RegExp(esc, "ig"), " ").replace(/manga\s*booster(\s*\d+)?/gi, " ");
}

/** Texto para el filtro de siempre: sin el set y, si el set es de aniversario, sin "anniversary" (ese filtro lo toma como reimpresión). */
function forKeep(title: string, c: Candidate) {
  // "... Release Event Cards": se quita el nombre del set pero no "Release Event", que keepSale pide en el título.
  let t = withoutSet(title, c.set_name.replace(/\s*release event cards?$/i, ""));
  if (POKEMON.has(c.game_id)) {
    t = t.replace(POKEMON_RARITY, " ");
    if (!ALT_TAG.test(c.name)) t = t.replace(/\balt(ernate)?\.?\s?art\b/gi, " ");
  }
  // Carta de aniversario: keepSale ya no toma "anniversary" como reimpresión y además lo pide en el título, así que se queda.
  return /anniversary/i.test(c.set_name) && !/anniversary/i.test(c.name) ? t.replace(/\d*(st|nd|rd|th)?\s*anniv(ersary)?\.?/gi, " ") : t;
}

/** Texto de la etiqueta PSA leído con OCR, corregido: "STO1" -> "ST01", "4OTH" -> "40TH"; "SB02JP" marca japonesa. */
export function normalizeLabel(label: string) {
  let t = label.replace(/(?<=[A-Z0-9])O(?=\d)|(?<=\d)O/g, "0")
    // La etiqueta a veces sale pegada: "SECRETRARE-SUPERALTART", "ALTERNATEART", "1STANNIVERSARY".
    .replace(/SUPER\s*ALT(ERNATE)?\s*ART/gi, " SUPER ALT ART ")
    .replace(/(?<!SUPER )ALT(ERNATE)?\s*ART/gi, (m) => ` ${/ERNATE/i.test(m) ? "ALTERNATE" : "ALT"} ART `)
    .replace(/SECRET\s*RARE/gi, " SECRET RARE ")
    .replace(/(\d(?:ST|ND|RD|TH))\s*ANNIV/gi, "$1 ANNIV")
    .replace(/\s+/g, " ").trim();
  if (/JP\b/.test(t) && !/\bjapanese\b/i.test(t)) t += " JAPANESE";
  return t;
}

/**
 * La carta de la venta entre las que tienen su número, o null si no queda una sola.
 * Filtro de siempre (keepSale: idioma, grado, alterna/normal, reimpresión) + el título debe traer alguna palabra del
 * nombre + versiones especiales: una carta "(Tournament Pack 06)" solo empata si el título dice "tournament"; la
 * "Super Alternate Art" solo con "super alt / SPR". Entre las que quedan gana la más específica (más etiquetas y
 * palabras del set en el título); si hay empate no se adivina.
 */
export function pickProduct(title: string, lang: Lang, grade: Grade, candidates: Candidate[], loose: string[] = []): Candidate | null {
  const t = title.toLowerCase().replace(/[^a-z0-9]+/g, " ");
  const has = (w: string) => ` ${t} `.includes(` ${w} `) || t.includes(w);
  const superAlt = SUPER_ALT.test(title.replace(DBS, " "));
  // Número suelto ("#104"): vale si el título no trae ese número completo con otro total ("104/113") y si nombra el set.
  const fullKeys = new Set(numbersIn(title).map(numKey));
  const strict = (c: Candidate) => hasNumber(title, c.number);
  const setWords = (c: Candidate) => words(c.set_name.replace(/^[A-Z0-9_-]+:\s*/, "").replace(/\([^()]*\)/g, " "));
  const codeIn = (c: Candidate) => !!c.set_code && c.set_code.replace(/[^a-z0-9]/gi, "").length >= 2
    && new RegExp(`(^|[^a-z0-9])${c.set_code.toLowerCase().replace(/[^a-z0-9]/g, "")}([^a-z0-9]|jp|$)`).test(t);
  const looseOk = (c: Candidate) => {
    const k = numKey(c.number);
    return loose.includes(k) && !fullKeys.has(k) && (codeIn(c) || setWords(c).some((w) => has(w) || has(w.replace(/s$/, ""))));
  };
  const ok = candidates
    .filter((c) => strict(c) || looseOk(c))
    .filter((c) => keepSale(forKeep(title, c), lang, c.name, c.set_name, strict(c) ? c.number : null, grade))
    // Pokémon: "Base Set (Shadowless)", "(1st Edition)": la versión del set debe venir en el título.
    .filter((c) => !POKEMON.has(c.game_id) || [...c.set_name.matchAll(/\(([^()]*)\)/g)].flatMap((m) => words(m[1])).every(has))
    .filter((c) => /super alternate art|super parallel/i.test(c.name) === superAlt)
    .filter((c) => !/\(alternate art \d+\)/i.test(c.name)) // alterna 2, 3...: el título no las distingue
    .filter((c) => { const b = baseWords(c.name); return b.length === 0 || b.some(has); })
    .map((c) => ({ c, ...tagWords(c.name) }))
    .filter(({ required }) => required.every((w) => ` ${t} `.includes(` ${w} `)))
    .map((x) => {
      // Set: palabras que están suman, las que faltan restan un poco ("Manga Booster 01" gana a "... Release Event Cards");
      // el código del set ("SB01", "FB05") en el texto suma más.
      const sw = words(x.c.set_name.replace(/^[A-Z0-9_-]+:\s*/, ""));
      const setScore = sw.filter(has).length - 0.5 * sw.filter((w) => !has(w)).length
        + (x.c.set_code && new RegExp(`(^|[^a-z0-9])${x.c.set_code.toLowerCase().replace(/[^a-z0-9]/g, "")}([^a-z0-9]|jp|$)`).test(t.replace(/\s+/g, " ")) ? 2 : 0);
      // Alterna con alterna: suma cuando el título y la carta coinciden (el filtro no lo revisa en las "Special ...").
      const alt = ALT_TAG.test(x.c.name) === /\balt(ernate)?\.?\s?art\b|\bparallel\b|\baa\b/i.test(title) ? 5 : 0;
      return { c: x.c, score: (strict(x.c) ? 1000 : 0) + x.required.length * 100 + x.optional.filter(has).length * 10 + alt + setScore };
    });
  if (ok.length === 0) return null;
  const best = Math.max(...ok.map((x) => x.score));
  const top = ok.filter((x) => x.score === best);
  return top.length === 1 ? top[0].c : null;
}

const fmtDate = (iso: string) => {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
};

/** Una venta del dataset en nuestro formato, o null si no es válida (sin título, sin precio en dólares). */
export function toSale(item: ApifyItem): (Sale & { ended: string }) | null {
  if (typeof item.title !== "string" || !item.title.trim()) return null;
  if (item.soldCurrency != null && item.soldCurrency !== "USD") return null;
  const price = Number(item.soldPrice);
  if (!Number.isFinite(price) || price <= 0 || price > 1_000_000) return null;
  const ended = typeof item.endedAt === "string" ? item.endedAt : "";
  return { price: Math.round(price * 100) / 100, date: ended ? fmtDate(ended) : null, title: item.title.replace(/\s+/g, " ").trim().slice(0, 160), ended };
}

const JP_WORDS = /\b(japan|japanese|jpn|jp|japon[eé]s)\b|japon[eé]s|日本/i;

export interface ImportStats {
  items: number; valid: number; matched: number; byPhoto: number; photosRead: number; noNumber: number; noMatch: number; ambiguousOrOther: number;
  cards: number; written: number; skippedNewer: number;
  /** Ventas empatadas por idioma y grado: "jp suelta", "jp psa10", "en psa10"... */
  byKind: Record<string, number>;
  sample: { title: string; product_id: number; name: string; grade: string; photo?: boolean }[];
}

/** Lee la etiqueta PSA de la foto del anuncio (texto de la etiqueta, o null si no se pudo). */
export type LabelReader = (photoUrl: string) => Promise<string | null>;

/** Foto del anuncio, solo si es de eBay (i.ebayimg.com): no se descarga nada de otros sitios. */
export function photoOf(item: ApifyItem & { fullResThumbnailUrl?: unknown; thumbnailUrl?: unknown }): string | null {
  for (const u of [item.fullResThumbnailUrl, item.thumbnailUrl]) {
    if (typeof u !== "string") continue;
    try { if (new URL(u).hostname === "i.ebayimg.com") return u; } catch { /* no es URL */ }
  }
  return null;
}

type Outcome = { product: Candidate; lang: Lang } | "noNumber" | "noMatch" | "ambiguous";

/**
 * Empata y (si no es prueba) guarda. Primero con el título; las que no empatan y tienen foto se leen con OCR
 * (la etiqueta PSA trae número, nombre y versión: "#SB01-023 SON GOKU ALTERNATE ART") y se vuelve a intentar con
 * etiqueta + título. Las ventas de una carta van de la más reciente a la más vieja.
 */
export async function importApify(items: ApifyItem[], opts: { dryRun?: boolean; label?: string; readLabel?: LabelReader; onMiss?: (m: { title: string; label: string | null; reason: string }) => void } = {}): Promise<ImportStats> {
  const stats: ImportStats = { items: items.length, valid: 0, matched: 0, byPhoto: 0, photosRead: 0, noNumber: 0, noMatch: 0, ambiguousOrOther: 0, cards: 0, written: 0, skippedNewer: 0, byKind: {}, sample: [] };
  type Row = { sale: Sale & { ended: string }; grade: Grade; games: [number, number | null]; photo: string | null };
  const rows: Row[] = [];
  const seen = new Set<string>();
  for (const it of items) {
    const sale = toSale(it);
    const games = gamesFor(it);
    const grade = sale && gradeOfSale(sale.title);
    if (!sale || !games || grade == null) continue;
    const id = typeof it.itemId === "string" || typeof it.itemId === "number" ? String(it.itemId) : "";
    if (id && seen.has(id)) continue;
    if (id) seen.add(id);
    stats.valid++;
    rows.push({ sale, grade, games, photo: photoOf(it as never) });
  }

  // Cartas por juego y número, consultadas una vez por par.
  const cache = new Map<string, Candidate[]>();
  async function candidates(game: number, numbers: string[]) {
    const missing = numbers.filter((n) => !cache.has(`${game}|${n}`));
    if (missing.length) {
      const { rows: cands } = await pool.query<Candidate>(
        `select p.id, p.game_id, p.name, p.number, s.name as set_name, s.abbreviation as set_code from products p join sets s on s.id = p.set_id
         where p.is_card and p.game_id = $1 and upper(p.number) = any($2::text[])`,
        [game, missing],
      );
      for (const n of missing) cache.set(`${game}|${n}`, []);
      for (const c of cands) cache.get(`${game}|${c.number.toUpperCase()}`)?.push(c);
    }
    return numbers.flatMap((n) => cache.get(`${game}|${n}`) ?? []);
  }
  // Cartas por número corto ("#104" -> todas las 104 del juego), para los títulos con número suelto.
  const keyCache = new Map<string, Candidate[]>();
  async function byKey(game: number, keys: string[]) {
    const missing = keys.filter((k) => !keyCache.has(`${game}|${k}`));
    if (missing.length) {
      const { rows: cands } = await pool.query<Candidate>(
        `select p.id, p.game_id, p.name, p.number, s.name as set_name, s.abbreviation as set_code from products p join sets s on s.id = p.set_id
         where p.is_card and p.game_id = $1 and p.number is not null and ${NUM_KEY_SQL} = any($2::text[])`,
        [game, missing],
      );
      for (const k of missing) keyCache.set(`${game}|${k}`, []);
      for (const c of cands) keyCache.get(`${game}|${numKey(c.number)}`)?.push(c);
    }
    return keys.flatMap((k) => keyCache.get(`${game}|${k}`) ?? []);
  }
  async function resolve(raw: string, r: Row): Promise<Outcome> {
    const text = normalizeTitle(raw);
    const numbers = numbersIn(text);
    const loose = looseKeysIn(text);
    if (numbers.length === 0 && loose.length === 0) return "noNumber";
    const lang: Lang = JP_WORDS.test(text) && r.games[1] ? "jp" : "en";
    const game = lang === "jp" ? r.games[1]! : r.games[0];
    const cands = [...await candidates(game, numbers), ...(loose.length ? await byKey(game, loose) : [])]
      .filter((c, i, all) => all.findIndex((x) => x.id === c.id) === i);
    if (cands.length === 0) return "noMatch";
    const p = pickProduct(text, lang, r.grade, cands, loose);
    return p ? { product: p, lang } : "ambiguous";
  }

  const groups = new Map<string, { product_id: number; lang: Lang; grade: Grade; sales: (Sale & { ended: string })[] }>();
  for (const r of rows) {
    let out = await resolve(r.sale.title, r);
    let photo = false;
    let labelText: string | null = null;
    // La etiqueta solo existe en las PSA: a las sueltas no se les lee la foto.
    if (typeof out === "string" && r.grade && r.photo && opts.readLabel) {
      const label = await opts.readLabel(r.photo).catch(() => null);
      labelText = label;
      if (label) {
        stats.photosRead++;
        // La etiqueta va primero: su número manda si el título trae otro.
        const second = await resolve(`${normalizeLabel(label)} ${r.sale.title}`, r);
        if (typeof second !== "string") { out = second; photo = true; }
      }
    }
    if (typeof out === "string") opts.onMiss?.({ title: r.sale.title, label: labelText, reason: out });
    if (out === "noNumber") { stats.noNumber++; continue; }
    if (out === "noMatch") { stats.noMatch++; continue; }
    if (out === "ambiguous") { stats.ambiguousOrOther++; continue; }
    stats.matched++;
    if (photo) stats.byPhoto++;
    const p = out.product;
    if (stats.sample.length < 60 && (photo || stats.sample.length < 20)) stats.sample.push({ title: r.sale.title, product_id: p.id, name: p.name, grade: r.grade, photo });
    stats.byKind[`${out.lang}${r.grade ? ` ${r.grade}` : " suelta"}`] = (stats.byKind[`${out.lang}${r.grade ? ` ${r.grade}` : " suelta"}`] ?? 0) + 1;
    const k = `${p.id}|${out.lang}|${r.grade}`;
    const g = groups.get(k) ?? { product_id: p.id, lang: out.lang, grade: r.grade, sales: [] };
    g.sales.push(r.sale);
    groups.set(k, g);
  }
  stats.cards = groups.size;
  if (opts.dryRun) return stats;

  for (const g of groups.values()) {
    g.sales.sort((a, b) => b.ended.localeCompare(a.ended));
    const newest = g.sales[0].ended;
    // Si la extensión ya guardó algo después de la venta más nueva del dataset, se queda lo de la extensión.
    // Lo que vino de otra carga de Apify sí se reemplaza (volver a correr un dataset agrega lo que antes no empató).
    const { rows: cur } = await pool.query<{ fetched_at: Date | null; status: string; query: string | null }>(
      "select fetched_at, status, query from ebay_sales where product_id = $1 and lang = $2 and grade = $3",
      [g.product_id, g.lang, g.grade],
    );
    if (cur[0]?.status === "ok" && !cur[0].query?.startsWith("apify:") && cur[0].fetched_at && newest && cur[0].fetched_at.toISOString().slice(0, 10) > newest.slice(0, 10)) {
      stats.skippedNewer++;
      continue;
    }
    await pool.query(
      "insert into ebay_sales (product_id, lang, grade, priority) values ($1, $2, $3, 2) on conflict (product_id, lang, grade) do nothing",
      [g.product_id, g.lang, g.grade],
    );
    await saveResult(
      { product_id: g.product_id, lang: g.lang, grade: g.grade, query: `apify: ${opts.label ?? "dataset"}`.slice(0, 200) },
      { sales: g.sales.map(({ price, date, title }) => ({ price, date, title })) },
    );
    stats.written++;
  }
  return stats;
}
