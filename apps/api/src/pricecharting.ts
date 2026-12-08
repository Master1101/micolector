// Precios de PriceCharting para las cartas japonesas sin TCGplayer (One Piece, Fusion World y Gundam).
// Los lee la extensión de la PC de Ogar desde las páginas de sets de pricecharting.com (su navegador normal, despacio,
// sin proxies ni nada que evada su verificación; si la pide, se detiene). Aquí solo se empatan y se guardan.
// Empate seguro o nada: por número de carta y versión (normal / alterna). Si hay dos posibles, se salta.
import { pool } from "./db.js";
import { HISTORY_MIN_MARKET } from "./sync/derived.js";
import { normalCeiling } from "./sync/ebay-queue.js";
import { average, langFor, mergeSales, type Sale } from "./ebay.js";
import { gameRank } from "./game-rank.js";
import { observePrice, refreshMainFromDecision, selectWinningPrice } from "./pricing.js";

export const PC_SOURCE = "pricecharting";
export const PC_BASE = "https://www.pricecharting.com";

/** Categorías de PriceCharting donde viven los sets que nos sirven (japoneses e ingleses). */
export const PC_CATEGORIES = ["pokemon-cards", "one-piece-cards", "dragon-ball-cards", "digimon-cards", "yugioh-cards",
  "lorcana-cards", "star-wars-cards", "magic-cards", "other-tcg-cards"];

/** Juegos japoneses cuyo precio suelto (Normal) es el de PriceCharting. Pokémon Japón sigue con TCGplayer. */
export const PC_RAW_GAMES = new Set([85, 1063, 1068, 1080, 1081, 1086]);
/**
 * Pokémon Japón: su precio suelto ya viene gratis de TCGplayer, así que aquí solo se lee su PSA 10 / PSA 9, y al final:
 * después de todos los demás juegos (sus sets y sus cartas de relleno). Portafolios y fichas abiertas siguen primero.
 */
export const PC_LAST_GAME = 85;

// [regex del slug, juego]. El primero que empata gana; otros idiomas (chino, coreano...) se ignoran.
const SLUG_GAMES: [RegExp, number | null][] = [
  [/^pokemon-japanese-/, 85],
  [/^pokemon-(chinese|korean|german|french|spanish|italian|portuguese|thai|indonesian|dutch|polish|russian)-/, null],
  [/^pokemon-/, 3],
  [/^one-piece-japanese-/, 1068],
  [/^one-piece-(chinese|korean|french)-/, null],
  [/^one-piece-/, 68],
  [/^dragon-ball-(fusion-world-japanese|japanese-fusion-world)-/, 1080],
  [/^dragon-ball-fusion-world-/, 80],
  [/^dragon-ball-super-/, 27],
  [/^gundam-japanese-/, 1086],
  [/^gundam-/, 86],
  [/^digimon-japanese-/, null],
  [/^digimon-/, 63],
  [/^yugioh-japanese-/, null],
  [/^yugioh-/, 2],
  [/^lorcana-/, 71],
  [/^magic-/, 1],
  [/^star-wars-unlimited-/, 79],
  [/^sorcery-contested-realm/, 77],
];
const SLUG_PREFIX = /^(pokemon-japanese|pokemon|one-piece-japanese|one-piece|dragon-ball-fusion-world-japanese|dragon-ball-japanese-fusion-world|dragon-ball-fusion-world|dragon-ball-super|gundam-japanese|gundam|digimon|yugioh|lorcana|magic|star-wars-unlimited|sorcery-contested-realms?)-/;

/** Juego nuestro de cada set de PriceCharting (por su slug), o null si no lo usamos. */
export function gameOfSlug(slug: string): number | null {
  for (const [re, game] of SLUG_GAMES) if (re.test(slug)) return game;
  return null;
}

/**
 * Número comparable entre PriceCharting y nosotros: sin "#", sin prefijo "UA01ST/", en mayúsculas; "025/191" y "25"
 * quedan iguales (Pokémon). Igual que PC_KEY en SQL.
 */
export function numberKey(n: string) {
  let k = n.trim().replace(/^#/, "").split(/\s+/)[0].toUpperCase();
  const m = k.match(/^(\d+)\/[A-Z0-9-]+$/);
  k = m ? m[1] : k.replace(/^[A-Z0-9]+\//, "");
  return /^\d+$/.test(k) ? k.replace(/^0+(\d)/, "$1") : k;
}
const PC_KEY = (col: string) => {
  const first = `upper(split_part(trim(${col}), ' ', 1))`;
  const k = `(case when ${first} ~ '^[0-9]+/[A-Z0-9-]+$' then split_part(${first}, '/', 1) else regexp_replace(${first}, '^[A-Z0-9]+/', '') end)`;
  return `(case when ${k} ~ '^[0-9]+$' then regexp_replace(${k}, '^0+([0-9])', '\\1') else ${k} end)`;
};

export type Kind = "normal" | "alt" | "other";
export interface PcRow { pcId: number; title: string; url: string; price: number | null; name: string; number: string; key: string; kind: Kind }

const NORMAL_TAG = /^(holo|foil|non[- ]?holo)$/i;
const ALT_TAG = /^(alternate art|alt art|parallel)( (holo|foil))?$/i;

/** "Roronoa Zoro [Alternate Art] OP01-001" -> nombre, número y versión. Null si no trae número. */
export function parseTitle(title: string): { name: string; number: string; kind: Kind } | null {
  const t = title.replace(/\s+/g, " ").trim();
  const m = t.match(/^(.*?)\s+#?([A-Z0-9]+(?:-[A-Z0-9]+)+|[A-Z]*\d+[A-Z0-9]*)$/i);
  if (!m || !/\d/.test(m[2])) return null;
  const tags = [...m[1].matchAll(/\[([^\]]*)\]/g)].map((x) => x[1].trim());
  const name = m[1].replace(/\[[^\]]*\]/g, " ").replace(/\s+/g, " ").trim();
  let kind: Kind = "other";
  if (tags.every((x) => NORMAL_TAG.test(x))) kind = "normal";
  else if (tags.length === 1 && ALT_TAG.test(tags[0])) kind = "alt";
  return { name, number: m[2].toUpperCase(), kind };
}

/** Versión de una carta nuestra: "Gundam" normal, "Gundam (Alternate Art 2)" o "(Parallel) (Alternate Art)" alterna, lo demás otra. */
export function kindOfName(name: string): Kind {
  const groups = [...name.matchAll(/\(([^()]*)\)/g)].map((m) => m[1].trim());
  if (!groups.length) return "normal";
  // "Law (Parallel) (Alternate Art)" también es alterna; "(Manga)", "(SP)", "(Wanted)"... no.
  return groups.every((g) => /^(alternate art|parallel)( \d+)?$/i.test(g)) ? "alt" : "other";
}

/** "$1,234.56" -> 1234.56. Solo dólares: si la página viniera en otra moneda no se guarda nada. */
export function parseUsd(text: string): number | null {
  const m = text.trim().match(/^\$\s?([\d,]+(?:\.\d+)?)$/);
  if (!m) return null;
  const v = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(v) && v > 0 ? v : null;
}

/** Filas tal como las manda la extensión: [id de PriceCharting, título, precio, liga /game/...]. */
export function parseRows(raw: unknown): PcRow[] {
  if (!Array.isArray(raw)) return [];
  const out: PcRow[] = [];
  for (const r of raw.slice(0, 2000)) {
    if (!Array.isArray(r)) continue;
    const pcId = Number(r[0]);
    const title = String(r[1] ?? "").slice(0, 300);
    const url = String(r[3] ?? "");
    if (!Number.isInteger(pcId) || pcId <= 0 || !/^\/game\/[\w%'.&-]+\/[\w%'.&-]+$/.test(url)) continue;
    const p = parseTitle(title);
    if (!p) continue;
    out.push({ pcId, title, url, price: parseUsd(String(r[2] ?? "")), ...p, key: numberKey(p.number) });
  }
  return out;
}

interface Ours { id: number; name: string; key: string; set_id: number; set_name: string; kind: Kind }

const words = (s: string) => new Set(s.toLowerCase().replace(/&/g, " and ").split(/[^a-z0-9]+/).filter((w) => w.length > 1 && w !== "the" && w !== "of"));
/** Cuántas palabras del slug (sin el prefijo del juego) comparte el nombre de nuestro set. */
export function setScore(slug: string, setName: string) {
  const s = words(slug.replace(SLUG_PREFIX, ""));
  let n = 0;
  for (const w of words(setName)) if (s.has(w)) n++;
  return n;
}

/** Nuestro set cuyo nombre se parece más al slug (uno solo con el puntaje más alto), o null. */
function setByName(ours: Ours[], slug: string): number | null {
  const sets = new Map(ours.map((o) => [o.set_id, setScore(slug, o.set_name)]));
  const ranked = [...sets].sort((a, b) => b[1] - a[1]);
  if (ranked.length && ranked[0][1] > 0 && (ranked.length === 1 || ranked[1][1] < ranked[0][1])) return ranked[0][0];
  return null;
}

/**
 * Empata las filas de un set de PriceCharting con nuestras cartas del juego. Devuelve [fila, producto] seguros.
 * El set de la página es el nuestro que más normales únicas comparte (si es claro); si no, el de nombre más parecido.
 * 1) Normales: una sola normal de PriceCharting con ese número y una sola nuestra en ese set.
 * 2) Alternas: una sola alterna en los dos lados, dentro de ese set.
 */
export function matchRows(slug: string, rows: PcRow[], ours: Ours[]): [PcRow, Ours][] {
  const byKey = <T extends { key: string; kind: Kind }>(xs: T[], kind: Kind) => {
    const m = new Map<string, T[]>();
    for (const x of xs) if (x.kind === kind) m.set(x.key, [...(m.get(x.key) ?? []), x]);
    return m;
  };
  const pcNormal = byKey(rows, "normal"), pcAlt = byKey(rows, "alt");
  const ourNormal = byKey(ours, "normal"), ourAlt = byKey(ours, "alt");

  // Set nuestro que corresponde a esta página: el que más normales únicas comparte.
  const votes = new Map<number, number>();
  for (const [key, list] of pcNormal) {
    const c = ourNormal.get(key);
    if (list.length === 1 && c?.length === 1) votes.set(c[0].set_id, (votes.get(c[0].set_id) ?? 0) + 1);
  }
  // Solo si es claro (3+ y 60% de los votos): una página de reimpresiones mezcla sets y ahí no se adivina.
  const ranked = [...votes].sort((a, b) => b[1] - a[1]);
  const total = ranked.reduce((n, [, v]) => n + v, 0);
  const mainSet = ranked.length && ranked[0][1] >= 3 && ranked[0][1] >= total * 0.6 ? ranked[0][0] : setByName(ours, slug);
  if (mainSet == null) return [];

  const out: [PcRow, Ours][] = [];
  for (const [key, list] of pcNormal) {
    if (list.length !== 1) continue;
    const cands = ourNormal.get(key) ?? [];
    // Siempre dentro del set de la página (o del set con nombre más parecido): así una reimpresión no pisa el original.
    const inSet = cands.filter((c) => c.set_id === mainSet);
    if (inSet.length === 1) out.push([list[0], inSet[0]]);
  }
  for (const [key, list] of pcAlt) {
    const cands = (ourAlt.get(key) ?? []).filter((c) => c.set_id === mainSet);
    if (list.length === 1 && cands.length === 1) out.push([list[0], cands[0]]);
  }
  return out;
}

/** Orden de popularidad de cada juego (game-rank.ts) para usarlo en SQL: [ids, lugares]. */
async function gameRanks() {
  const { rows } = await pool.query<{ id: number; name: string }>("select id, name from games");
  return [rows.map((g) => g.id), rows.map((g) => gameRank(g.name))];
}

/** Días para volver a leer un set: los de precio suelto japonés seguido; los demás solo dan el empate carta a carta. */
export const PC_SET_DAYS_PRICE = 6;
export const PC_SET_DAYS_MAP = 90;

/** Para el registro de la extensión: qué se busca en cada set y por qué toca. */
export interface PcSetInfo {
  game: string;
  lang: "en" | "jp";
  /** true: se toma el precio suelto (japonesas de PC_RAW_GAMES); false: solo se aprende qué carta es cuál, para leer su PSA después. */
  price: boolean;
  why: "demanda" | "nuevo" | "refresco" | "reintento";
  /** Cartas de portafolios o abiertas de ese set que aún no tienen su liga de PriceCharting. */
  demand?: number;
}

/** Cartas pedidas (en portafolios o abiertas en los últimos 60 días) que aún no tienen su carta de PriceCharting. */
const DEMAND_SQL = `p.is_card and (p.id in (select product_id from portfolio_items)
  or p.id in (select product_id from ebay_sales where priority <= 1 and requested_at > now() - interval '60 days'))`;

/**
 * Sets de PriceCharting que traen cartas pedidas aún sin empatar: [slug, cuántas]. Si el set ya se leyó se conoce
 * por pc_sets.set_id; si no, por el nombre más parecido (uno solo). Solo los que nunca se leyeron o se bloquearon:
 * si ya se leyó y la carta no empató, volver a leerlo no ayuda.
 */
async function demandSets(): Promise<Map<string, number>> {
  const { rows: want } = await pool.query<{ set_id: number; set_name: string; game_id: number; n: number }>(
    `select p.set_id, s.name as set_name, p.game_id, count(*)::int as n
     from products p join sets s on s.id = p.set_id
     where ${DEMAND_SQL} and not exists (select 1 from pc_cards pc where pc.product_id = p.id)
     group by 1, 2, 3`,
  );
  const out = new Map<string, number>();
  if (!want.length) return out;
  const { rows: sets } = await pool.query<{ slug: string; game_id: number; set_id: number | null; due: boolean }>(
    `select slug, game_id, set_id,
            (fetched_at is null or (status = 'blocked' and fetched_at < now() - interval '1 day')) as due
     from pc_sets where game_id = any($1::int[])`,
    [[...new Set(want.map((w) => w.game_id))]],
  );
  for (const w of want) {
    const same = sets.filter((x) => x.game_id === w.game_id);
    let pick = same.filter((x) => x.set_id === w.set_id);
    if (!pick.length) {
      const scored = same.filter((x) => x.set_id == null).map((x) => [x, setScore(x.slug, w.set_name)] as const)
        .filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
      if (scored.length && (scored.length === 1 || scored[1][1] < scored[0][1])) pick = [scored[0][0]];
    }
    for (const x of pick) if (x.due) out.set(x.slug, (out.get(x.slug) ?? 0) + w.n);
  }
  return out;
}

/**
 * Sets por leer: primero los que traen cartas pedidas (portafolios / abiertas) que aún no tienen liga, luego los que
 * nunca se leyeron (por popularidad del juego), los japoneses con precio suelto de aquí (PC_RAW_GAMES) cada 6 días y
 * los demás cada 90 (de esos solo se usa el empate carta a carta, y casi nunca cambia).
 */
export async function pcQueue(limit: number) {
  const [ids, ranks] = await gameRanks();
  const { rows } = await pool.query<{ slug: string; game_id: number; game: string; fetched: boolean; blocked: boolean }>(
    `select s.slug, s.game_id, g.name as game, s.fetched_at is not null as fetched, coalesce(s.status = 'blocked', false) as blocked
     from pc_sets s join games g on g.id = s.game_id left join unnest($2::int[], $3::int[]) as r(id, rank) on r.id = s.game_id
     where s.fetched_at is null
        or s.fetched_at < now() - case when s.game_id = any($4::int[]) then $6::int else $7::int end * interval '1 day'
        or (s.status = 'blocked' and s.fetched_at < now() - interval '1 day')
     order by s.fetched_at is not null, s.game_id = $5, coalesce(r.rank, 999), s.fetched_at nulls first, s.slug limit $1`,
    [limit, ids, ranks, [...PC_RAW_GAMES], PC_LAST_GAME, PC_SET_DAYS_PRICE, PC_SET_DAYS_MAP],
  );
  const demand = await demandSets();
  const info: Record<string, PcSetInfo> = {};
  const { rows: extra } = demand.size
    ? await pool.query<{ slug: string; game_id: number; game: string }>(
      "select s.slug, s.game_id, g.name as game from pc_sets s join games g on g.id = s.game_id where s.slug = any($1::text[])", [[...demand.keys()]])
    : { rows: [] };
  const describe = (slug: string, game_id: number, game: string, why: PcSetInfo["why"]) => {
    info[slug] = { game, lang: /^[a-z-]*japanese/.test(slug) || /jap/i.test(game) ? "jp" : "en", price: PC_RAW_GAMES.has(game_id), why,
      ...(demand.has(slug) ? { demand: demand.get(slug) } : {}) };
  };
  const first = extra.sort((a, b) => (demand.get(b.slug) ?? 0) - (demand.get(a.slug) ?? 0));
  for (const x of first) describe(x.slug, x.game_id, x.game, "demanda");
  for (const x of rows) if (!info[x.slug]) describe(x.slug, x.game_id, x.game, x.blocked ? "reintento" : x.fetched ? "refresco" : "nuevo");
  const sets = Object.keys(info).slice(0, limit);
  const { rows: last } = await pool.query<{ last: string | null }>("select max(found_at)::text as last from pc_sets");
  // También si aún no hay sets en inglés: antes solo se guardaban los japoneses.
  const { rows: en } = await pool.query<{ n: number }>(
    "select count(*)::int as n from pc_sets where not (game_id = any($1::int[]))", [[...PC_RAW_GAMES]]);
  const discover = !last[0]?.last || Date.now() - Date.parse(last[0].last) > 7 * 86400000 || en[0].n === 0;
  return { discover, categories: PC_CATEGORIES, sets, info: Object.fromEntries(sets.map((s) => [s, info[s]])) };
}

/** Guarda los sets encontrados en las categorías (los de juegos o idiomas que no usamos se ignoran). En una consulta. */
export async function saveSets(slugs: unknown) {
  if (!Array.isArray(slugs)) return 0;
  const found = new Map<string, number>();
  for (const raw of slugs.slice(0, 8000)) {
    let slug: string;
    try { slug = decodeURIComponent(String(raw)).replace(/^\/console\//, "").trim(); } catch { continue; }
    const game = gameOfSlug(slug);
    if (game && /^[\w'.&-]+$/.test(slug)) found.set(slug, game);
  }
  const r = await pool.query(
    `insert into pc_sets (slug, game_id) select * from unnest($1::text[], $2::int[])
     on conflict (slug) do update set found_at = now()`,
    [[...found.keys()], [...found.values()]],
  );
  // Aunque no haya nada nuevo, que no se vuelvan a buscar esta semana.
  await pool.query("update pc_sets set found_at = now()");
  return r.rowCount ?? 0;
}

/** Resultado de un set: sus filas (o que PriceCharting pidió verificación). */
export async function saveSetResult(slug: string, result: { blocked: true } | { rows: unknown }) {
  const { rows: sets } = await pool.query<{ game_id: number }>("select game_id from pc_sets where slug = $1", [slug]);
  const game = sets[0]?.game_id;
  if (!game) return { status: "unknown" };
  if ("blocked" in result) {
    await pool.query("update pc_sets set status = 'blocked', fetched_at = now() where slug = $1", [slug]);
    return { status: "blocked" };
  }
  const rows = parseRows(result.rows);
  const keys = [...new Set(rows.map((r) => r.key))];
  const { rows: found } = await pool.query<{ id: number; name: string; number: string; set_id: number; set_name: string }>(
    `select p.id, p.name, p.number, p.set_id, s.name as set_name
     from products p join sets s on s.id = p.set_id
     where p.game_id = $1 and p.is_card and p.number is not null
       and ${PC_KEY("p.number")} = any($2::text[])`,
    [game, keys],
  );
  const ours: Ours[] = found.map((p) => ({ ...p, key: numberKey(p.number), kind: kindOfName(p.name) }));
  // Todo en pocas consultas: Vercel corta cada llamada a los 10 s y un set trae hasta ~300 cartas.
  const pairs = matchRows(slug, rows, ours);
  const setVotes = new Map<number, number>();
  for (const [, p] of pairs) setVotes.set(p.set_id, (setVotes.get(p.set_id) ?? 0) + 1);
  if (pairs.length) {
    await pool.query(
      `insert into pc_cards (pc_id, product_id, slug, url, title, price, updated_at)
       select t.pc_id, t.product_id, $1, t.url, t.title, t.price, now()
       from unnest($2::int[], $3::int[], $4::text[], $5::text[], $6::numeric[]) as t(pc_id, product_id, url, title, price)
       on conflict (pc_id) do update set product_id = excluded.product_id, slug = excluded.slug, url = excluded.url,
         title = excluded.title, price = excluded.price, updated_at = now()`,
      [slug, pairs.map(([r]) => r.pcId), pairs.map(([, p]) => p.id), pairs.map(([r]) => r.url), pairs.map(([r]) => r.title), pairs.map(([r]) => r.price)],
    );
  }
  // En inglés el precio suelto sigue siendo el de TCGplayer: de esos sets solo se guarda el empate (para leer PSA).
  const withPrice = PC_RAW_GAMES.has(game) ? pairs.filter(([r]) => r.price != null) : [];
  // Alternas primero: su precio sirve de tope para la normal del mismo número.
  const alts = withPrice.filter(([, p]) => p.kind === "alt");
  await applyPcPrices(alts.map(([r, p]) => ({ id: p.id, price: r.price! })));
  const normals = withPrice.filter(([, p]) => p.kind === "normal");
  const caps = await normalCaps(game, [...new Set(normals.map(([, p]) => p.key))]);
  const ok = normals.filter(([r, p]) => priceUnderCap(r.price!, caps.get(p.key)));
  const capped = normals.filter((x) => !ok.includes(x)).map(([, p]) => p.id);
  await applyPcPrices(ok.map(([r, p]) => ({ id: p.id, price: r.price! })));
  await clearPcPrices(capped);
  const priced = alts.length + ok.length;
  const setId = [...setVotes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const status = rows.length ? "ok" : "empty";
  await pool.query(
    "update pc_sets set status = $2, rows = $3, matched = $4, set_id = $5, fetched_at = now() where slug = $1",
    [slug, status, rows.length, pairs.length, setId],
  );
  return { status, rows: rows.length, matched: pairs.length, priced, capped: capped.length };
}

/** Juego en inglés (TCGplayer) de cada juego japonés, como en ebay-queue. */
const EN_OF_JP: Record<number, number> = { 85: 3, 1063: 63, 1068: 68, 1080: 80, 1081: 81, 1086: 86 };
const NK = (col: string) => `regexp_replace(upper(split_part(trim(${col}), ' ', 1)), '^[A-Z0-9]+/', '')`;
interface Cap { jpAlt: number | null; enNormal: number | null; alts: number }

/** Referencias de precio por número de carta (igual que normalCeiling, pero de todo el set en dos consultas). */
async function normalCaps(game: number, keys: string[]) {
  const out = new Map<string, Cap>();
  if (!keys.length) return out;
  const { rows: a } = await pool.query<{ k: string; jp_alt: number | null; n: number }>(
    `select ${NK("number")} as k, min(main_market) filter (where main_market > 0)::float8 as jp_alt, count(*)::int as n
     from products where game_id = $1 and is_card and name ~* 'alternate art|parallel' and ${NK("number")} = any($2::text[])
     group by 1`,
    [game, keys],
  );
  const { rows: e } = await pool.query<{ k: string; en: number }>(
    `select ${NK("number")} as k, min(main_market)::float8 as en
     from products where game_id = $1 and is_card and main_market > 0 and name not like '%(%' and ${NK("number")} = any($2::text[])
     group by 1`,
    [EN_OF_JP[game] ?? -1, keys],
  );
  for (const k of keys) out.set(k, { jpAlt: null, enNormal: null, alts: 0 });
  for (const r of a) Object.assign(out.get(r.k) ?? {}, { jpAlt: r.jp_alt, alts: r.n });
  for (const r of e) Object.assign(out.get(r.k) ?? {}, { enNormal: r.en });
  return out;
}

/** Mismo tope que normalPriceOk con referencias ya leídas. */
export function priceUnderCap(price: number, c: Cap | undefined) {
  const en = c?.enNormal ?? null;
  const caps = [c?.jpAlt ?? null, en == null ? null : Math.max(en * 5, en + 10)].filter((x): x is number => x != null && x > 0);
  if (caps.length) return price < Math.min(...caps);
  return (c?.alts ?? 0) === 0 || price <= JP_NORMAL_MAX_WITH_ALTS;
}

/** applyPcPrice para muchas cartas a la vez. */
export async function applyPcPrices(items: { id: number; price: number }[]) {
  if (!items.length) return;
  const ids = items.map((x) => x.id), prices = items.map((x) => x.price);
  await pool.query(
    `insert into prices_current (product_id, sub_type, source, market, updated_at)
     select t.id, 'Normal', $3, t.price, now() from unnest($1::int[], $2::numeric[]) as t(id, price)
     on conflict (product_id, sub_type, source) do update set
       market_prev = case when prices_current.updated_at < now() - interval '5 days'
                          then prices_current.market else prices_current.market_prev end,
       market = excluded.market, updated_at = now()`,
    [ids, prices, PC_SOURCE],
  );
  await pool.query(
    `insert into price_history (product_id, sub_type, source, week, market)
     select t.id, 'Normal', $3, date_trunc('week', current_date)::date, t.price
     from unnest($1::int[], $2::numeric[]) as t(id, price) where t.price >= $4
     on conflict (product_id, sub_type, source, week) do update set market = excluded.market`,
    [ids, prices, PC_SOURCE, HISTORY_MIN_MARKET],
  );
  for (const item of items) {
    await observePrice({ productId: item.id, subType: "Normal", source: PC_SOURCE, price: item.price });
    await selectWinningPrice(item.id, "Normal", "jp");
    await refreshMainFromDecision(item.id);
  }
  await pool.query(
    `update products p set main_sub_type = 'Normal', main_market = pc.market, main_change_pct = pc.change_pct, main_listed = false
     from prices_current pc where pc.product_id = p.id and pc.sub_type = 'Normal' and pc.source = $2 and p.id = any($1::int[])`,
    [ids, PC_SOURCE],
  );
}

/** clearPcPrice para muchas cartas a la vez. */
export async function clearPcPrices(ids: number[]) {
  if (!ids.length) return;
  await pool.query("delete from prices_current where product_id = any($1::int[]) and sub_type = 'Normal' and source = $2", [ids, PC_SOURCE]);
  await pool.query("delete from price_history where product_id = any($1::int[]) and sub_type = 'Normal' and source = $2", [ids, PC_SOURCE]);
  await pool.query(
    `update products set main_sub_type = null, main_market = null, main_change_pct = null, main_listed = false
     where id = any($1::int[]) and not exists (select 1 from prices_current pc where pc.product_id = products.id and pc.sub_type = 'Normal')`,
    [ids],
  );
}

/** En japonés una normal casi nunca pasa de US$10 (~200 pesos) si la carta tiene alternas: ese precio es de la alterna. */
export const JP_NORMAL_MAX_WITH_ALTS = 10;

/**
 * ¿El precio de PriceCharting para la versión normal japonesa es creíble? PriceCharting a veces junta ventas de la
 * alterna (o de un premio) en la normal. Mismo tope que eBay (normalCeiling: menos que su alterna japonesa y no más de
 * 5 veces la normal en inglés); sin esa referencia, si la carta tiene alternas, no más de US$10.
 */
export async function normalPriceOk(productId: number, price: number) {
  const cap = await normalCeiling(productId);
  if (cap != null) return price < cap;
  const { rows } = await pool.query<{ alts: number }>(
    `select count(*)::int as alts from products a join products p on p.id = $1
     where a.game_id = p.game_id and a.id <> p.id and a.is_card and a.name ~* 'alternate art|parallel'
       and regexp_replace(upper(split_part(trim(a.number), ' ', 1)), '^[A-Z0-9]+/', '')
         = regexp_replace(upper(split_part(trim(p.number), ' ', 1)), '^[A-Z0-9]+/', '')`,
    [productId],
  );
  return (rows[0]?.alts ?? 0) === 0 || price <= JP_NORMAL_MAX_WITH_ALTS;
}

/** Quita el precio de PriceCharting de una carta (y su historial) y su precio principal si venía de ahí. */
export async function clearPcPrice(productId: number) {
  await pool.query("delete from prices_current where product_id = $1 and sub_type = 'Normal' and source = $2", [productId, PC_SOURCE]);
  await pool.query("delete from price_history where product_id = $1 and sub_type = 'Normal' and source = $2", [productId, PC_SOURCE]);
  await pool.query(
    `update products set main_sub_type = null, main_market = null, main_change_pct = null, main_listed = false
     where id = $1 and not exists (select 1 from prices_current pc where pc.product_id = products.id and pc.sub_type = 'Normal')`,
    [productId],
  );
}

/** Vuelve a revisar los precios de PriceCharting de las normales japonesas ya guardados; quita los que no pasan el tope. */
export async function recheckPcNormals() {
  const { rows } = await pool.query<{ product_id: number; name: string; market: number }>(
    `select pc.product_id, p.name, pc.market::float8 as market from prices_current pc join products p on p.id = pc.product_id
     where pc.source = $1 and pc.sub_type = 'Normal' and p.name not like '%(%'`,
    [PC_SOURCE],
  );
  let cleared = 0;
  for (const r of rows) {
    if (await normalPriceOk(r.product_id, r.market)) continue;
    await clearPcPrice(r.product_id);
    cleared++;
  }
  return { checked: rows.length, cleared };
}

/**
 * Precio "Ungraded" de PriceCharting como variante Normal (fuente 'pricecharting'). Se conserva eBay para comparar fechas.
 */
export async function applyPcPrice(productId: number, price: number) {
  await pool.query(
    `insert into prices_current (product_id, sub_type, source, market, updated_at) values ($1, 'Normal', $3, $2, now())
     on conflict (product_id, sub_type, source) do update set
       market_prev = case when prices_current.updated_at < now() - interval '5 days'
                          then prices_current.market else prices_current.market_prev end,
       market = excluded.market, updated_at = now()`,
    [productId, price, PC_SOURCE],
  );
  if (price >= HISTORY_MIN_MARKET) {
    await pool.query(
      `insert into price_history (product_id, sub_type, source, week, market)
       values ($1, 'Normal', $3, date_trunc('week', current_date)::date, $2)
       on conflict (product_id, sub_type, source, week) do update set market = excluded.market`,
      [productId, price, PC_SOURCE],
    );
  }
  await observePrice({ productId, subType: "Normal", source: PC_SOURCE, price, evidenceUrl: await pcUrlOf(productId) });
  await selectWinningPrice(productId, "Normal", "jp");
  await refreshMainFromDecision(productId);
  await pool.query(
    `update products p set main_sub_type = 'Normal', main_market = pc.market, main_change_pct = pc.change_pct, main_listed = false
     from prices_current pc where pc.product_id = p.id and pc.sub_type = 'Normal' and pc.source = $2 and p.id = $1`,
    [productId, PC_SOURCE],
  );
}

/** Liga a la carta en PriceCharting (PriceCharting pide citar la fuente con liga). */
export async function pcUrlOf(productId: number) {
  const { rows } = await pool.query<{ url: string }>(
    "select url from pc_cards where product_id = $1 order by updated_at desc limit 1", [productId]);
  return rows[0] ? PC_BASE + rows[0].url : null;
}

// ---------- Cartas una por una: PSA 10 y PSA 9 con sus últimas ventas ----------

/** Días para volver a leer una carta: las de portafolio más seguido. */
export const PC_CARD_DAYS = 20;
export const PC_CARD_DAYS_PORTFOLIO = 20;

export interface PcCardItem {
  pc_id: number; product_id: number; url: string; name: string; game_id: number;
  /** Para el registro: set y juego de la carta, y por qué toca (portafolio, abierta por alguien o relleno por popularidad). */
  set_name?: string; game?: string; why?: "portafolio" | "abierta" | "popularidad";
}

/**
 * Cartas por leer en PriceCharting, en este orden:
 * 0) las de algún portafolio, 1) las que alguien abrió (su cuadro PSA las pidió) y aún no se leen desde entonces,
 * 2) relleno por popularidad: juego (game-rank), luego sets con más cartas en portafolios o abiertas, luego las más caras.
 * Solo cartas ya empatadas en pc_cards (su set de PriceCharting ya se leyó). Nunca leídas, o con más de 60 días
 * (Ogar, 6 dic); las que pidieron verificación, otra vez al día siguiente. Al actualizar por popularidad se saltan las
 * que eBay ya buscó en PSA 10 y PSA 9 dentro del plazo (sus ventas ya se juntan en ebay_sales).
 */
export async function pcCardQueue(limit: number): Promise<PcCardItem[]> {
  const [ids, ranks] = await gameRanks();
  const { rows } = await pool.query<PcCardItem & { prio: number }>(
    `with c as (
       select distinct on (pc.product_id) pc.pc_id, pc.product_id, pc.url, pc.graded_at, pc.grade_status, pc.updated_at as pc_updated_at, p.name, p.game_id, p.set_id,
              p.main_market,
              exists (select 1 from portfolio_items i where i.product_id = pc.product_id) as in_portfolio,
              (select max(e.requested_at) from ebay_sales e where e.product_id = pc.product_id and e.grade <> '' and e.priority <= 1) as asked_at,
              -- Cuándo eBay (no esta misma página) buscó por última vez los dos grados: si fue hace poco, no hace falta leerla aquí.
              (select case when count(*) = 2 then min(e.fetched_at) end from ebay_sales e
                where e.product_id = pc.product_id and e.grade in ('psa10', 'psa9') and e.query <> 'pricecharting'
                  and e.status in ('ok', 'none')) as ebay_at
       from pc_cards pc join products p on p.id = pc.product_id
       order by pc.product_id, pc.updated_at desc
     ),
     pop as (
       select p.set_id, count(distinct p.id)::int as n from products p
       where p.id in (select product_id from portfolio_items)
          or p.id in (select product_id from ebay_sales where priority <= 1 and requested_at > now() - interval '60 days')
       group by p.set_id
     )
     select c.pc_id, c.product_id, c.url, c.name, c.game_id, st.name as set_name, g.name as game,
            case when c.in_portfolio then 0 when c.asked_at > coalesce(c.graded_at, 'epoch') then 1 else 2 end as prio
     from c join sets st on st.id = c.set_id join games g on g.id = c.game_id
            left join pop on pop.set_id = c.set_id
            left join unnest($2::int[], $3::int[]) as r(id, rank) on r.id = c.game_id
     where (c.grade_status = 'blocked' and c.graded_at < now() - interval '1 day')
        or c.asked_at > coalesce(c.graded_at, 'epoch')
        or ((c.graded_at is null or c.graded_at < now() - (case when c.in_portfolio then $4::int else $5::int end) * interval '1 day'
             or (c.game_id = any($7::int[]) and c.pc_updated_at < now() - $5::int * interval '1 day'))
            -- Relleno por popularidad: si eBay ya trajo PSA 10 y PSA 9 dentro del plazo, se salta (no buscar dos veces lo mismo).
            and (c.in_portfolio or c.ebay_at is null or c.ebay_at < now() - $5::int * interval '1 day'))
     order by prio, (c.game_id = $6 and not c.in_portfolio and not coalesce(c.asked_at > coalesce(c.graded_at, 'epoch'), false)), coalesce(r.rank, 999), coalesce(pop.n, 0) desc, c.main_market desc nulls last, c.product_id
     limit $1`,
    [limit, ids, ranks, PC_CARD_DAYS_PORTFOLIO, PC_CARD_DAYS, PC_LAST_GAME, [...PC_RAW_GAMES]],
  );
  const WHY = ["portafolio", "abierta", "popularidad"] as const;
  return rows.map(({ pc_id, product_id, url, name, game_id, set_name, game, prio }) => ({ pc_id, product_id, url, name, game_id, set_name, game, why: WHY[prio] }));
}

/** Ventas tal como las manda la extensión: [{date, title, price}] (precio "$1,234.56" o número, en dólares). */
export function parseSales(raw: unknown): Sale[] {
  if (!Array.isArray(raw)) return [];
  const out: Sale[] = [];
  for (const s of raw.slice(0, 20)) {
    if (!s || typeof s !== "object") continue;
    const o = s as Record<string, unknown>;
    const price = typeof o.price === "number" ? o.price : parseUsd(String(o.price ?? ""));
    if (price == null || !Number.isFinite(price) || price <= 0) continue;
    const date = pcSaleDate(o.date);
    out.push({ price: Math.round(price * 100) / 100, date, title: String(o.title ?? "").slice(0, 200), src: "pc" });
  }
  // Más recientes primero.
  return out.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
}

/** PriceCharting also emits dates like "Tue Dec 08". Convert those to ISO dates before PostgreSQL sees them. */
function pcSaleDate(value: unknown): string | null {
  const s = String(value ?? "").trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return s.slice(0, 10);
  const m = s.match(/^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)?\s*([A-Za-z]{3})\s+(\d{1,2})(?:,?\s+(\d{4}))?$/i);
  if (!m) return null;
  const months: Record<string, string> = { jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06", jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12" };
  const month = months[m[1].toLowerCase()];
  const day = Number(m[2]);
  if (!month || day < 1 || day > 31) return null;
  let year = m[3] ? Number(m[3]) : new Date().getUTCFullYear();
  if (!m[3]) {
    const now = new Date();
    const candidate = new Date(Date.UTC(year, Number(month) - 1, day));
    if (candidate.getTime() > now.getTime() + 86_400_000) year--;
  }
  const date = new Date(Date.UTC(year, Number(month) - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() + 1 !== Number(month) || date.getUTCDate() !== day) return null;
  return `${year}-${month}-${String(day).padStart(2, "0")}`;
}

/** PSA 9 de la tabla "Grade 9" de PriceCharting, que mezcla casas: solo títulos con "PSA 9" exacto y sin autógrafo. */
export function onlyPsa9(sales: Sale[]) {
  return sales.filter((s) => (/\bpsa\s*(mint\s*)?9(?!\d|\.\d)/i.test(s.title) && !/\b(auto|autograph|signed|bgs|cgc|sgc|beckett)\b/i.test(s.title)));
}

export interface PcCardResult { pcId: number; blocked?: boolean; raw?: unknown; psa10?: unknown; psa10Sales?: unknown; psa9Sales?: unknown }

/**
 * Resultado de una carta: precio PSA 10 de PriceCharting (o la mediana de sus últimas 3 ventas si no lo trae),
 * PSA 9 = mediana de las últimas 3 ventas PSA 9. Van como variantes "PSA 10"/"PSA 9" con fuente 'pricecharting'
 * (quitan las de eBay del mismo grado) y sus ventas al cuadro "Gradeadas (PSA)" de la ficha.
 */
export async function saveCardResult(r: PcCardResult) {
  const pcId = Number(r.pcId);
  if (!Number.isInteger(pcId)) return { status: "unknown" };
  const { rows } = await pool.query<{ product_id: number; game_id: number }>(
    "select pc.product_id, p.game_id from pc_cards pc join products p on p.id = pc.product_id where pc.pc_id = $1", [pcId]);
  const card = rows[0];
  if (!card) return { status: "unknown" };
  if (r.blocked) {
    await pool.query("update pc_cards set grade_status = 'blocked', graded_at = now() where pc_id = $1", [pcId]);
    return { status: "blocked" };
  }
  const lang = langFor(card.game_id, "en")!;
  const raw = typeof r.raw === "number" ? r.raw : parseUsd(String(r.raw ?? ""));
  const rawSaved = raw != null && PC_RAW_GAMES.has(card.game_id) && await normalPriceOk(card.product_id, raw) ? raw : null;
  if (rawSaved != null) await applyPcPrice(card.product_id, rawSaved);
  const s10 = parseSales(r.psa10Sales);
  const s9 = onlyPsa9(parseSales(r.psa9Sales));
  const listed10 = typeof r.psa10 === "number" ? r.psa10 : parseUsd(String(r.psa10 ?? ""));
  let priced = 0;
  const prices: Record<"psa10" | "psa9", number | null> = { psa10: null, psa9: null };
  for (const [grade, label, fresh] of [["psa10", "PSA 10", s10], ["psa9", "PSA 9", s9]] as const) {
    // Se juntan con las de eBay que ya teníamos: el precio sale de las 3 ventas más recientes de las dos fuentes.
    const { rows: old } = await pool.query<{ sales: Sale[] }>(
      "select sales from ebay_sales where product_id = $1 and lang = $2 and grade = $3", [card.product_id, lang, grade]);
    const sales = mergeSales(fresh, old[0]?.sales ?? []);
    const price = average(sales) ?? (grade === "psa10" ? listed10 : null);
    // Los dos grados quedan buscados con esta misma página, aunque uno no tenga ventas: así la fila de eBay
    // no vuelve a pedir ese grado hasta que toque actualizar (STALE_DAYS).
    await pool.query(
      `insert into ebay_sales (product_id, lang, grade, priority, status, query, sales, avg_price, fetched_at)
       values ($1, $2, $3, 2, $4, 'pricecharting', $5::jsonb, $6, now())
       on conflict (product_id, lang, grade) do update set status = excluded.status, query = excluded.query,
         sales = excluded.sales, avg_price = excluded.avg_price, fetched_at = now()`,
      [card.product_id, lang, grade, sales.length ? "ok" : "none", JSON.stringify(sales), price],
    );
    if (price == null) continue;
    await applyGradedPrice(card.product_id, label, price);
    prices[grade] = price;
    priced++;
  }
  const status = priced ? "ok" : "none";
  await pool.query("update pc_cards set grade_status = $2, graded_at = now() where product_id = $1", [card.product_id, status]);
  return { status, priced, lang, raw: rawSaved, ...prices };
}

/** Variante "PSA 10"/"PSA 9" con fuente 'pricecharting' (y su punto semanal); quita la de eBay del mismo grado. */
async function applyGradedPrice(productId: number, label: string, price: number) {
  await pool.query(
    `insert into prices_current (product_id, sub_type, source, market, updated_at) values ($1, $2, $3, $4, now())
     on conflict (product_id, sub_type, source) do update set
       market_prev = case when prices_current.updated_at < now() - interval '5 days'
                          then prices_current.market else prices_current.market_prev end,
       market = excluded.market, updated_at = now()`,
    [productId, label, PC_SOURCE, price],
  );
  if (price >= HISTORY_MIN_MARKET) {
    await pool.query(
      `insert into price_history (product_id, sub_type, source, week, market)
       values ($1, $2, $3, date_trunc('week', current_date)::date, $4)
       on conflict (product_id, sub_type, source, week) do update set market = excluded.market`,
      [productId, label, PC_SOURCE, price],
    );
  }
  await observePrice({ productId, subType: label, source: PC_SOURCE, price, evidenceUrl: await pcUrlOf(productId) });
  const { rows: game } = await pool.query<{ game_id: number }>("select game_id from products where id = $1", [productId]);
  await selectWinningPrice(productId, label, langFor(game[0]?.game_id ?? 0, "en"));
}
