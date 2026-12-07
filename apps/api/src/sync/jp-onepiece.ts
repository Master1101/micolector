// One Piece (Japón): lee la lista oficial de cartas japonesa (fotos y qué salió en Japón) y la de Asia en inglés
// (nombres en inglés, mismas series y mismos ids de carta), y las guarda como el juego 1068.
// Es una lectura pública y lenta (una página por serie, con pausa). Si el sitio responde con bloqueo o verificación,
// nos detenemos: no se evade.
import { pool } from "../db.js";
import { romanize } from "./romaji.js";

export const OP_JP_GAME = 1068;
export const OP_EN_GAME = 68;
export const SET_OFFSET = 1_400_000_000;
const JP = "https://www.onepiece-cardgame.com";
const ASIA = "https://asia-en.onepiece-cardgame.com";
const UA = "TCGHitsBot/1.0 (+https://micolector.ogcmaster11.workers.dev)";

export interface Series { id: number; name: string }
export interface OfficialCard { key: string; number: string; rarity: string; type: string; name: string; image: string }

const ENTITIES: Record<string, string> = { amp: "&", quot: '"', lt: "<", gt: ">", apos: "'", nbsp: " " };
export function decode(s: string) {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}
export const text = (s: string) => decode(decode(s).replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();

/** Series del selector de la lista ("550118" = OP-18 en japonés, "556118" en Asia). */
export function parseSeries(html: string): Series[] {
  const select = html.match(/<select[^>]*name="series"[\s\S]*?<\/select>/)?.[0] ?? html;
  return [...select.matchAll(/<option value="(\d{6})"[^>]*>([^<]*)/g)].map((m) => ({ id: Number(m[1]), name: text(m[2]) }));
}

/** Cartas de una página de serie: id con versión, número, rareza, tipo, nombre y foto (URL absoluta). */
export function parseCards(html: string, base: string): OfficialCard[] {
  const out: OfficialCard[] = [];
  for (const m of html.matchAll(/<dl class="modalCol" id="([^"]+)">([\s\S]*?)<\/dl>/g)) {
    const body = m[2];
    const info = [...(body.match(/<div class="infoCol">([\s\S]*?)<\/div>/)?.[1] ?? "").matchAll(/<span>([^<]*)<\/span>/g)].map((x) => text(x[1]));
    const name = text(body.match(/<div class="cardName">([\s\S]*?)<\/div>/)?.[1] ?? "");
    const src = body.match(/<div class="frontCol">[\s\S]*?data-src="([^"]+)"/)?.[1];
    if (!name || !info[0]) continue;
    out.push({
      key: decode(m[1]),
      number: info[0],
      rarity: info[1] ?? "",
      type: info[2] ?? "",
      name,
      image: src ? new URL(decode(src), `${base}/cardlist/`).href : "",
    });
  }
  return out;
}

/** "BOOSTER PACK -The Dominance Of God- [OP-18]" -> { name: "The Dominance Of God", code: "OP-18" }. */
export function setName(raw: string) {
  const code = raw.match(/\[([A-Z]+-?\d+[A-Z]*)\]|【([A-Z]+-?\d+[A-Z]*)】/);
  let name = raw.replace(/\[[^\]]*\]|【[^】]*】/g, "").trim();
  const inner = name.match(/-\s*(.+?)\s*-\s*$/);
  if (inner) name = inner[1];
  return { name: name.replace(/\s+/g, " ").trim(), code: code ? (code[1] ?? code[2]) : null };
}

/** Nombre con su versión: OP18-001 -> "Luffy"; _p1 -> "Luffy (Alternate Art)"; _p2 -> "Luffy (Alternate Art 2)".
 *  Las reimpresiones (_r1) llevan el nombre normal: el set (Premium Booster) ya dice que es reimpresión. */
export function variantName(name: string, key: string) {
  const p = key.match(/_p(\d+)$/i);
  if (!p) return name;
  return Number(p[1]) === 1 ? `${name} (Alternate Art)` : `${name} (Alternate Art ${p[1]})`;
}

/** Liga a la página del producto de la serie ("/products/op18.html"), si la lista la trae. */
export function productLink(html: string) {
  return html.match(/href="(\/products\/(?:[a-z0-9_-]+\/)?[a-z0-9_-]+\.(?:html|php))"/i)?.[1] ?? null;
}

/** Fecha de venta de la página del producto: "2026年11月21日[土]発売" o, en las viejas, "発売日 ... 2022.07.22(金)". */
export function releaseDate(html: string) {
  const m = html.match(/(20\d\d)年(\d{1,2})月(\d{1,2})日[^<]{0,6}発売/)
    ?? html.match(/発売日<\/h4>\s*<div[^>]*>\s*(20\d\d)\.(\d{1,2})\.(\d{1,2})/);
  return m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : null;
}

/** Página -> HTML. Lanza Blocked si el sitio bloquea o pide verificación. */
export class Blocked extends Error {}
export type Loader = (url: string) => Promise<string>;

export const fetchLoader: Loader = async (url) => {
  const r = await fetch(url, { headers: { "user-agent": UA, "accept-language": "ja,en" }, redirect: "follow" });
  const html = await r.text();
  if (r.status === 403 || r.status === 429 || r.status === 503 || /captcha|challenge-platform|cf-chl/i.test(html)) {
    throw new Blocked(`${url} respondió ${r.status}`);
  }
  if (!r.ok) throw new Error(`${url} respondió ${r.status}`);
  return html;
};

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function syncOnePieceJapan(opts: { load?: Loader; delayMs?: number; maxSeries?: number } = {}) {
  const load = opts.load ?? fetchLoader;
  const delay = opts.delayMs ?? 2000;
  const jpIndex = await load(`${JP}/cardlist/`);
  // De la serie más vieja a la más nueva: cada carta queda en el set donde salió primero (las reimpresiones de
  // Premium Booster y las promos se quedan solo con sus versiones nuevas).
  let series = parseSeries(jpIndex).sort((a, b) => a.id - b.id);
  if (opts.maxSeries) series = series.slice(0, opts.maxSeries);
  const stats = { series: 0, cards: 0, new: 0, blocked: false };

  // Nombres en inglés de nuestra BD (One Piece de TCGplayer) por número, por si Asia no trae la carta.
  const enByNumber = await englishNames(OP_EN_GAME);
  const seen = new Set<string>();
  // Nombre en inglés de Asia por número, de cualquier serie: sirve a las versiones que Asia no trae (promos japonesas).
  const asiaByNumber = new Map<string, string>();

  for (const s of series) {
    try {
      const jpHtml = await load(`${JP}/cardlist/?series=${s.id}`);
      await sleep(delay);
      // Asia usa la misma serie con 556 en vez de 550.
      let asia: OfficialCard[] = [];
      let asiaSeries: Series | undefined;
      try {
        const asiaHtml = await load(`${ASIA}/cardlist/?series=${s.id + 6000}`);
        asia = parseCards(asiaHtml, ASIA);
        asiaSeries = parseSeries(asiaHtml).find((x) => x.id === s.id + 6000);
      } catch (e) {
        if (e instanceof Blocked) throw e;
        console.warn(`  Asia sin la serie ${s.id + 6000}:`, (e as Error).message);
      }
      await sleep(delay);
      const asiaByKey = new Map(asia.map((c) => [c.key, c]));
      for (const c of asia) if (!asiaByNumber.has(c.number.toUpperCase())) asiaByNumber.set(c.number.toUpperCase(), c.name);
      const cards = parseCards(jpHtml, JP).filter((c) => !seen.has(c.key));
      cards.forEach((c) => seen.add(c.key));
      const { name: rawSet, code } = setName(asiaSeries?.name ?? s.name);
      const name = await romanize(rawSet);
      const setId = SET_OFFSET + s.id;
      // Fecha de venta en Japón (una vez por set): de la página del producto que liga la lista.
      let published: string | null = null;
      const prev = await pool.query<{ published_on: string | null }>("select published_on from sets where id = $1", [setId]);
      const link = productLink(jpHtml);
      if (!prev.rows[0]?.published_on && link) {
        try {
          published = releaseDate(await load(`${JP}${link}`));
        } catch (e) {
          if (e instanceof Blocked) throw e;
        }
        await sleep(delay);
      }
      await pool.query(
        `insert into sets (id, game_id, name, abbreviation, published_on) values ($1, $2, $3, $4, $5)
         on conflict (id) do update set name = excluded.name, abbreviation = excluded.abbreviation,
           published_on = coalesce(sets.published_on, excluded.published_on), updated_at = now()`,
        [setId, OP_JP_GAME, name, code, published],
      );
      const english = (c: OfficialCard) => {
        const num = c.number.toUpperCase();
        return asiaByKey.get(c.key)?.name ?? asiaByNumber.get(num) ?? enByNumber.get(numberKey(num)) ?? c.name;
      };
      if (cards.length) stats.new += await upsertCards("onepiece", OP_JP_GAME, cards, setId, english, `${JP}/cardlist/?series=${s.id}`);
      stats.series++;
      stats.cards += cards.length;
      console.log(`  ${name}${code ? ` [${code}]` : ""}: ${cards.length} cartas`);
    } catch (e) {
      if (e instanceof Blocked) {
        console.log(`La lista oficial nos frenó (${e.message}): nos detenemos aquí.`);
        stats.blocked = true;
        break;
      }
      console.error(`  falló la serie ${s.id}:`, (e as Error).message);
    }
  }
  return stats;
}

/** Clave para comparar números entre idiomas: sin la rareza pegada ("BT1-010 R") ni el prefijo de set de
 *  Union Arena ("UA01ST/CGH-1-001" y "UE01ST/CGH-1-001" -> "CGH-1-001"). Igual que en queries.ts. */
export const numberKey = (n: string) => n.toUpperCase().trim().split(/\s+/)[0].replace(/^[A-Z0-9]+\//, "");

/** Nombres en inglés de un juego de TCGplayer por número: el más simple, sin " - número" ni paréntesis. */
export async function englishNames(game: number) {
  const { rows } = await pool.query<{ number: string; name: string }>(
    "select number, name from products where game_id = $1 and is_card and number is not null order by id",
    [game],
  );
  const out = new Map<string, string>();
  for (const r of rows) {
    const name = r.name.replace(/\s*\(.*$/, "").replace(/\s+-\s+\S*\d\S*\s*$/, "").trim();
    const key = numberKey(r.number);
    const prev = out.get(key);
    if (name && (!prev || name.length < prev.length)) out.set(key, name);
  }
  return out;
}

/** Guarda cartas oficiales como productos del juego japonés (ids propios, estables por carta). Regresa cuántas son nuevas. */
export async function upsertCards(source: string, game: number, cards: OfficialCard[], setId: number,
  baseName: (c: OfficialCard) => string, sourceUrl: string) {
  const keys = cards.map((c) => c.key);
  const ins = await pool.query(
    `insert into jp_products (source, card_key, product_id)
     select $2, k, nextval('jp_product_ids') from unnest($1::text[]) k
     on conflict do nothing returning card_key`,
    [keys, source],
  );
  const ids = await pool.query<{ card_key: string; product_id: number }>(
    "select card_key, product_id from jp_products where source = $2 and card_key = any($1)",
    [keys, source],
  );
  const idByKey = new Map(ids.rows.map((r) => [r.card_key, r.product_id]));
  const rows = [];
  for (const c of cards) {
    // Sin nombre en inglés: el japonés en letras latinas.
    const name = variantName(await romanize(baseName(c)), c.key);
    rows.push({
      id: idByKey.get(c.key), game_id: game, set_id: setId, name, clean_name: name, number: c.number,
      rarity: c.rarity || null, is_card: true, image_url: c.image || null, tcgplayer_url: null,
      extended: { jp_name: c.name, card_key: c.key, type: c.type || undefined, source_url: sourceUrl },
    });
  }
  await pool.query(
    `insert into products (id, game_id, set_id, name, clean_name, number, rarity, is_card, image_url, tcgplayer_url, extended, updated_at)
     select id, game_id, set_id, name, clean_name, number, rarity, is_card, image_url, tcgplayer_url, extended, now()
     from jsonb_to_recordset($1::jsonb) as x(id int, game_id int, set_id int, name text, clean_name text, number text,
       rarity text, is_card boolean, image_url text, tcgplayer_url text, extended jsonb)
     on conflict (id) do update set
       set_id = excluded.set_id, name = excluded.name, clean_name = excluded.clean_name, number = excluded.number,
       rarity = excluded.rarity, image_url = excluded.image_url, extended = excluded.extended, updated_at = now()`,
    [JSON.stringify(rows)],
  );
  return ins.rowCount ?? 0;
}
