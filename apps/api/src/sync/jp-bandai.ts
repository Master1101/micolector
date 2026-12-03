// Otros juegos japoneses con lista oficial de Bandai (mismo esquema que One Piece): Digimon, Dragon Ball Super
// Fusion World, Union Arena y Gundam. Cada serie oficial = un set; cada imagen de carta = una carta con su versión.
// El nombre en inglés sale de la carta con el mismo número en TCGplayer; si aún no sale en inglés, queda el japonés.
// Lectura pública y lenta; si el sitio bloquea o pide verificación, nos detenemos: no se evade.
import { pool } from "../db.js";
import { romanize } from "./romaji.js";
import { Blocked, decode, englishNames, fetchLoader, numberKey, type Loader, type OfficialCard, type Series, SET_OFFSET, setName, sleep, text, upsertCards } from "./jp-onepiece.js";

export interface BandaiSource {
  key: string;           // jp_products.source
  game: number;          // juego japonés (nuestro id)
  enGame: number;        // juego en inglés de TCGplayer
  name: string;          // nombre del juego japonés
  base: string;          // origen del sitio
  index: string;         // página con la lista de series
  seriesUrl: (id: number) => string;
  /** Los códigos de set no coinciden con los de inglés (Union Arena): el nombre sale de las cartas. */
  setsByCards?: boolean;
  /** Número de carta a partir del nombre de la imagen (sin versión). */
  number?: (key: string) => string;
}

export const BANDAI: BandaiSource[] = [
  {
    key: "digimon", game: 1063, enGame: 63, name: "Digimon Card Game (Japón)", base: "https://digimoncard.com",
    index: "https://digimoncard.com/cards/?search=true", seriesUrl: (id) => `https://digimoncard.com/cards/?search=true&category=${id}`,
  },
  {
    key: "dbfw", game: 1080, enGame: 80, name: "Dragon Ball Super Fusion World (Japón)", base: "https://www.dbs-cardgame.com",
    index: "https://www.dbs-cardgame.com/fw/jp/cardlist/", seriesUrl: (id) => `https://www.dbs-cardgame.com/fw/jp/cardlist/?search=true&category%5B0%5D=${id}`,
  },
  {
    key: "unionarena", game: 1081, enGame: 81, name: "Union Arena (Japón)", base: "https://www.unionarena-tcg.com",
    index: "https://www.unionarena-tcg.com/jp/cardlist/?search=true", seriesUrl: (id) => `https://www.unionarena-tcg.com/jp/cardlist/?search=true&series=${id}`,
    // UA01ST_CGH-1-001 -> UA01ST/CGH-1-001
    number: (k) => k.replace("_", "/"),
    setsByCards: true,
  },
  {
    key: "gundam", game: 1086, enGame: 86, name: "Gundam Card Game (Japón)", base: "https://www.gundam-gcg.com",
    index: "https://www.gundam-gcg.com/jp/cards/", seriesUrl: (id) => `https://www.gundam-gcg.com/jp/cards/index.php?search=true&package=${id}`,
  },
];

/** Código de set comparable entre idiomas: "BT-01" = "BT01" = "BT1"; Union Arena "UA01ST" = "UE01ST" en inglés. */
export const setKey = (code: string) =>
  code.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^UA/, "UE").replace(/([A-Z])0+(\d)/g, "$1$2");

/** Nombres de sets en inglés (TCGplayer) por código: "UE27BT: Umamusume" -> "Umamusume". */
async function englishSets(game: number) {
  const { rows } = await pool.query<{ abbreviation: string; name: string }>(
    "select abbreviation, name from sets where game_id = $1 and abbreviation is not null order by published_on nulls last",
    [game],
  );
  const out = new Map<string, string>();
  for (const r of rows) {
    const k = setKey(r.abbreviation);
    if (!out.has(k)) out.set(k, r.name.replace(/^[A-Z0-9_-]+:\s*/, ""));
  }
  return out;
}

/** Set en inglés donde salió primero cada carta (por número), para los juegos sin códigos comparables. */
async function englishSetByNumber(game: number) {
  const { rows } = await pool.query<{ number: string; name: string }>(
    `select p.number, s.name from products p join sets s on s.id = p.set_id
     where p.game_id = $1 and p.is_card and p.number is not null order by s.published_on nulls last, s.id`,
    [game],
  );
  const out = new Map<string, string>();
  for (const r of rows) if (!out.has(numberKey(r.number))) out.set(numberKey(r.number), r.name.replace(/^[A-Z0-9_-]+:\s*/, ""));
  return out;
}

/** El valor que más se repite, si aparece más de `min` veces (null si no). */
function mostCommon(values: (string | undefined)[], min = 0) {
  const n = new Map<string, number>();
  for (const v of values) if (v) n.set(v, (n.get(v) ?? 0) + 1);
  const [top, count] = [...n].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
  return count > min ? top : null;
}

/** Series del buscador: <option value="503042"> o <li data-val="584012"> con 6 dígitos. */
export function parseSeriesAny(html: string): Series[] {
  const seen = new Map<number, string>();
  for (const m of html.matchAll(/(?:<option value|data-val)="(\d{6})"[^>]*>([^<]*)/g)) {
    const id = Number(m[1]);
    if (!seen.has(id)) seen.set(id, text(m[2]));
  }
  return [...seen].map(([id, name]) => ({ id, name }));
}

/** Versión de la carta sin el número: "_p1", "_P2", "_r1"; "_f" (frente de líder) se quita. */
const VARIANT = /((?:_[a-z]\d*)+)$/i;

/** Cartas de una página: cada <img> cuya imagen está en .../card/<clave>.(png|webp|jpg) con su alt (número y nombre). */
export function parseCardImages(html: string, pageUrl: string, number?: (key: string) => string): OfficialCard[] {
  const out = new Map<string, OfficialCard>();
  // Rareza cuando la página la trae junto a la carta (Digimon: popupCol con cardRarity).
  const rarity = new Map<string, string>();
  for (const m of html.matchAll(/id="([^"]+)">[\s\S]{0,600}?class="cardNo">\s*([^<]*?)\s*<\/li>[\s\S]{0,300}?class="cardRarity">\s*([^<]*?)\s*<\/li>/g)) {
    rarity.set(m[1], m[3]);
  }
  for (const tag of html.matchAll(/<img\b[^>]*>/g)) {
    // data-src primero: en las listas con carga diferida, src es una imagen de relleno.
    const src = tag[0].match(/data-src="([^"]+)"/)?.[1] ?? tag[0].match(/\ssrc="([^"]+)"/)?.[1];
    const alt = tag[0].match(/alt="([^"]*)"/)?.[1];
    const fm = src?.match(/\/card\/(?:[a-z]{2}\/)?([^"/?]+)\.(?:png|webp|jpg)/i);
    if (!src || alt === undefined || !fm) continue;
    const m = [tag[0], src, fm[1], alt];
    const file = decode(m[2]);
    if (/noimage|dummy|token/i.test(file) || /_b(_|$)/i.test(file)) continue;
    const key = file.replace(/_f(?=_|$)/i, "");
    if (out.has(key)) continue;
    const bare = key.replace(VARIANT, "");
    const num = number ? number(bare) : bare;
    // El alt trae "FB12-001 ベジータ", "BT27-001グリモン" o solo el nombre.
    const label = text(m[3]);
    const name = label.startsWith(num) ? label.slice(num.length).trim() : label;
    if (!name) continue;
    out.set(key, { key, number: num, rarity: rarity.get(key) ?? "", type: "", name, image: new URL(decode(m[1]), pageUrl).href });
  }
  return [...out.values()];
}

export async function syncBandaiJapan(src: BandaiSource, opts: { load?: Loader; delayMs?: number; maxSeries?: number } = {}) {
  const load = opts.load ?? fetchLoader;
  const delay = opts.delayMs ?? 2000;
  await pool.query(
    "insert into games (id, name, display_name, enabled) values ($1, $2, $2, true) on conflict (id) do nothing",
    [src.game, src.name],
  );
  // De la serie más vieja a la más nueva: cada carta queda en el set donde salió primero.
  let series = parseSeriesAny(await load(src.index)).sort((a, b) => a.id - b.id);
  if (opts.maxSeries) series = series.slice(0, opts.maxSeries);
  await sleep(delay);
  const enByNumber = await englishNames(src.enGame);
  const enSets = src.setsByCards ? new Map<string, string>() : await englishSets(src.enGame);
  const enSetByNumber = await englishSetByNumber(src.enGame);
  const seen = new Set<string>();
  const stats = { game: src.key, series: 0, cards: 0, new: 0, blocked: false };
  for (const s of series) {
    try {
      const url = src.seriesUrl(s.id);
      const cards = parseCardImages(await load(url), url, src.number).filter((c) => !seen.has(c.key));
      await sleep(delay);
      cards.forEach((c) => seen.add(c.key));
      if (!cards.length) continue;
      const { name: raw, code } = setName(s.name);
      // "ブースターパック IGNITION OF X" -> "IGNITION OF X": sin el tipo de producto en japonés si el nombre es en inglés.
      // Si el código no coincide (o el juego no los tiene comparables): el set en inglés de la mayoría de sus cartas.
      // Solo para sets con código: las promos juntan cartas de muchos sets.
      const byCards = code ? mostCommon(cards.map((c) => enSetByNumber.get(numberKey(c.number))), cards.length / 2) : null;
      const name = (code && enSets.get(setKey(code))) || byCards || await romanize( raw.replace(/^[^\x00-\x7F]+[\s\u3000]+(?=[A-Za-z0-9])/, "")
        .replace(/^(ブースターパック|エクストラブースター|スタートデッキ|スターターデッキ|テーマブースター|アドバンスドデッキ|プレミアムブースター)[\s\u3000]+/, "").trim() || raw);
      const setId = SET_OFFSET + s.id;
      await pool.query(
        `insert into sets (id, game_id, name, abbreviation) values ($1, $2, $3, $4)
         on conflict (id) do update set name = excluded.name, abbreviation = excluded.abbreviation, updated_at = now()`,
        [setId, src.game, name, code],
      );
      stats.new += await upsertCards(src.key, src.game, cards, setId, (c) => enByNumber.get(numberKey(c.number)) ?? c.name, url);
      stats.series++;
      stats.cards += cards.length;
      console.log(`  ${name}${code ? ` [${code}]` : ""}: ${cards.length} cartas`);
    } catch (e) {
      if (e instanceof Blocked) {
        console.log(`${src.key}: la lista oficial nos frenó (${e.message}): nos detenemos aquí.`);
        stats.blocked = true;
        break;
      }
      console.error(`  ${src.key}: falló la serie ${s.id}:`, (e as Error).message);
    }
  }
  return stats;
}
