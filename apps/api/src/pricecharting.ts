// Precios de PriceCharting para las cartas japonesas sin TCGplayer (One Piece, Fusion World y Gundam).
// Los lee la extensión de la PC de Ogar desde las páginas de sets de pricecharting.com (su navegador normal, despacio,
// sin proxies ni nada que evada su verificación; si la pide, se detiene). Aquí solo se empatan y se guardan.
// Empate seguro o nada: por número de carta y versión (normal / alterna). Si hay dos posibles, se salta.
import { pool } from "./db.js";
import { HISTORY_MIN_MARKET } from "./sync/derived.js";
import { normalCeiling } from "./sync/ebay-queue.js";

export const PC_SOURCE = "pricecharting";
export const PC_BASE = "https://www.pricecharting.com";

/** Categorías de PriceCharting donde viven los sets japoneses que nos sirven. */
export const PC_CATEGORIES = ["one-piece-cards", "dragon-ball-cards", "other-tcg-cards"];

/** Juego nuestro de cada set japonés de PriceCharting (por su slug), o null si no lo usamos. */
export function gameOfSlug(slug: string): number | null {
  if (/^one-piece-japanese-/.test(slug)) return 1068;
  if (/^dragon-ball-(fusion-world-japanese|japanese-fusion-world)-/.test(slug)) return 1080;
  if (/^gundam-japanese-/.test(slug)) return 1086;
  return null;
}

/** Número comparable (igual que NUMBER_KEY de ebay-queue): sin "#", sin prefijo "UA01ST/", en mayúsculas. */
export const numberKey = (n: string) => n.trim().replace(/^#/, "").split(/\s+/)[0].toUpperCase().replace(/^[A-Z0-9]+\//, "");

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
  const s = words(slug.replace(/^(one-piece-japanese|dragon-ball-fusion-world-japanese|dragon-ball-japanese-fusion-world|gundam-japanese)-/, ""));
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

/** Sets por leer: los que nunca se leyeron o tienen más de 6 días, los más viejos primero. */
export async function pcQueue(limit: number) {
  const { rows } = await pool.query<{ slug: string }>(
    `select slug from pc_sets
     where fetched_at is null or fetched_at < now() - interval '6 days'
        or (status = 'blocked' and fetched_at < now() - interval '1 day')
     order by fetched_at nulls first, slug limit $1`,
    [limit],
  );
  const { rows: last } = await pool.query<{ last: string | null }>("select max(found_at)::text as last from pc_sets");
  const discover = !last[0]?.last || Date.now() - Date.parse(last[0].last) > 7 * 86400000;
  return { discover, categories: PC_CATEGORIES, sets: rows.map((r) => r.slug) };
}

/** Guarda los sets japoneses encontrados en las categorías (los que no usamos se ignoran). */
export async function saveSets(slugs: unknown) {
  if (!Array.isArray(slugs)) return 0;
  let n = 0;
  for (const raw of slugs.slice(0, 2000)) {
    const slug = decodeURIComponent(String(raw)).replace(/^\/console\//, "").trim();
    const game = gameOfSlug(slug);
    if (!game || !/^[\w'.&-]+$/.test(slug)) continue;
    const r = await pool.query(
      `insert into pc_sets (slug, game_id) values ($1, $2) on conflict (slug) do update set found_at = now()`, [slug, game]);
    n += r.rowCount ?? 0;
  }
  // Aunque no haya nada nuevo, que no se vuelvan a buscar esta semana.
  await pool.query("update pc_sets set found_at = now()");
  return n;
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
       and regexp_replace(upper(split_part(trim(p.number), ' ', 1)), '^[A-Z0-9]+/', '') = any($2::text[])`,
    [game, keys],
  );
  const ours: Ours[] = found.map((p) => ({ ...p, key: numberKey(p.number), kind: kindOfName(p.name) }));
  // Alternas primero: su precio sirve de tope para la normal del mismo número.
  const pairs = matchRows(slug, rows, ours).sort((a, b) => Number(a[1].kind === "normal") - Number(b[1].kind === "normal"));
  let priced = 0, capped = 0;
  const setVotes = new Map<number, number>();
  for (const [row, p] of pairs) {
    setVotes.set(p.set_id, (setVotes.get(p.set_id) ?? 0) + 1);
    await pool.query(
      `insert into pc_cards (pc_id, product_id, slug, url, title, price, updated_at) values ($1, $2, $3, $4, $5, $6, now())
       on conflict (pc_id) do update set product_id = excluded.product_id, slug = excluded.slug, url = excluded.url,
         title = excluded.title, price = excluded.price, updated_at = now()`,
      [row.pcId, p.id, slug, row.url, row.title, row.price],
    );
    if (row.price == null) continue;
    if (p.kind === "normal" && !(await normalPriceOk(p.id, row.price))) {
      await clearPcPrice(p.id);
      capped++;
      continue;
    }
    await applyPcPrice(p.id, row.price);
    priced++;
  }
  const setId = [...setVotes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const status = rows.length ? "ok" : "empty";
  await pool.query(
    "update pc_sets set status = $2, rows = $3, matched = $4, set_id = $5, fetched_at = now() where slug = $1",
    [slug, status, rows.length, pairs.length, setId],
  );
  return { status, rows: rows.length, matched: pairs.length, priced, capped };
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
 * Precio "Ungraded" de PriceCharting como variante Normal (fuente 'pricecharting') y precio principal de la carta.
 * Su Normal de eBay se quita (ventas y PSA de eBay se quedan): así cada carta tiene un solo precio Normal.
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
  await pool.query("delete from prices_current where product_id = $1 and sub_type = 'Normal' and source = 'ebay'", [productId]);
  await pool.query("delete from price_history where product_id = $1 and sub_type = 'Normal' and source = 'ebay'", [productId]);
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
