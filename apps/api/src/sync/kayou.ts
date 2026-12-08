// Kayou (cartas en inglés): lee el sitio oficial (kayouofficial.com/en-US). Cada licencia (Naruto, My Little Pony...)
// es un juego, cada serie es un set, y cada carta trae nombre, rareza, código impreso y foto oficial.
// El sitio es Next.js: los datos vienen dentro de la página (RSC), no hay API. Solo cartas, no mercancía.
// Lectura pública y lenta; si el sitio bloquea o pide verificación, nos detenemos: no se evade.
// Los precios no vienen de aquí: salen de las ventas de eBay (juegos en KAYOU_GAMES, ver ebay.ts).
import { pool } from "../db.js";
import { KAYOU_GAMES } from "../ebay.js";
import { Blocked, fetchLoader, type Loader, type OfficialCard, sleep, upsertCards } from "./jp-onepiece.js";

const BASE = "https://www.kayouofficial.com/en-US";
/** Los sets de Kayou van entre los japoneses (>= SET_OFFSET) para que la API mande su portada (cover_url). */
export const KAYOU_SET_BASE = 1_450_000_000;
const SEQ_BASE = 1_500_000_000;

/** Juego (licencia) -> nuestro id. Fijos, para que un set nuevo no cambie nada. */
export const KAYOU_IPS: Record<string, number> = {
  "Naruto": 1101, "My Little Pony": 1102, "Demon Slayer": 1103, "KPop Demon Hunters": 1104,
  "tokidoki": 1105, "Winx Club": 1106, "Monster Jam": 1107,
};
export const kayouGameName = (ip: string) => `Kayou ${ip}`;

export interface KayouSeries {
  id: string; ip: string; ipId: string; section: string; title: string;
  cards: KayouCard[]; cover: string | null; releasedOn: string | null; code: string | null;
}
export interface KayouCard { id: string; name: string; rarity: string; idCode: string; image: string; back: string | null }

/** Junta los pedazos `self.__next_f.push([1,"..."])` de una página de Next.js en un solo texto. */
export function rscText(html: string): string {
  let out = "";
  for (const m of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) {
    try { out += JSON.parse(m[1]) as string; } catch { /* pedazo roto: se ignora */ }
  }
  return out;
}

/** El objeto o lista JSON que empieza justo después de `marker` (cuenta llaves y respeta las comillas). */
export function jsonAfter(text: string, marker: string): unknown {
  const at = text.indexOf(marker);
  if (at < 0) return null;
  const start = at + marker.length;
  const open = text[start];
  if (open !== "{" && open !== "[") return null;
  const close = open === "{" ? "}" : "]";
  let depth = 0, inStr = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inStr) { if (c === "\\") i++; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === open) depth++;
    else if (c === close && --depth === 0) return JSON.parse(text.slice(start, i + 1));
  }
  return null;
}

interface IpPage { ips: { id: string; name: string; productTypes?: { id: string; label: string }[];
  sections: { eyebrow?: string; title: string; series: { id: string; title: string; productTypeId: string }[] }[] }[] }

/** Series de cartas por licencia (sin mercancía: marcos, álbumes, bolígrafos...). */
export function parseIps(html: string): { ip: string; ipId: string; section: string; id: string; title: string }[] {
  const data = jsonAfter(rscText(html), '"data":') as IpPage | null;
  const out: ReturnType<typeof parseIps> = [];
  for (const ip of data?.ips ?? []) {
    const merch = new Set((ip.productTypes ?? []).filter((t) => /merch/i.test(t.label)).map((t) => t.id));
    for (const sec of ip.sections ?? []) {
      if (/merch/i.test(sec.eyebrow ?? "")) continue;
      for (const s of sec.series) {
        if (!merch.has(s.productTypeId)) out.push({ ip: ip.name, ipId: ip.id, section: sec.title, id: s.id, title: s.title });
      }
    }
  }
  return out;
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
/** "September 2025" -> "2025-09-01". */
export function releaseMonth(text: string | undefined): string | null {
  const m = text?.toLowerCase().match(/([a-z]+)\s+(20\d\d)/);
  const i = m ? MONTHS.indexOf(m[1]) : -1;
  return m && i >= 0 ? `${m[2]}-${String(i + 1).padStart(2, "0")}-01` : null;
}

/** Foto más ligera: el sitio guarda cada imagen en png (más de 1 MB) y en webp (~130 KB). */
export const lightImage = (url: string) => url.replace(/\.(png|jpe?g)$/i, ".webp");

/** "A New Chapter Begins!\n5/5" -> "A New Chapter Begins! (5/5)". */
export const cardName = (raw: string) => {
  const parts = raw.split(/\n+/).map((x) => x.trim()).filter(Boolean);
  const tail = parts.length > 1 && /^\d+\/\d+$/.test(parts[parts.length - 1]) ? ` (${parts.pop()})` : "";
  return parts.join(" ") + tail;
};

/** Nombre del set: "Heaven Scroll" + "Series 1" -> "Heaven Scroll - Series 1" (el sitio escribió "Seires" una vez). */
export function kayouSetName(section: string, title: string) {
  const t = title.replace(/^Seires/i, "Series").trim();
  return t.toLowerCase() === section.toLowerCase() ? section.trim() : `${section.trim()} - ${t}`;
}

/** Datos de una serie desde su página; null si no trae cartas. */
export function parseSeriesPage(html: string, meta: { id: string; ip: string; ipId: string; section: string; title: string }): KayouSeries | null {
  const detail = jsonAfter(rscText(html), '"detail":') as {
    cards?: { id: string; name: string; rarity: string; idCode?: string; image: string; backImage?: string }[];
    editions?: { heroBoxImage?: string; productSpecs?: { label: string; value: string }[] }[];
  } | null;
  // Algunas series (My Little Pony "Discord!!!") no traen nombres: la carta queda con su código impreso.
  const cards = (detail?.cards ?? []).filter((c) => c.image && (c.name || c.idCode)).map((c) => ({
    id: c.id, name: cardName(c.name || c.idCode!.replace(/※/g, "")), rarity: c.rarity ?? "", idCode: c.idCode ?? "", image: c.image, back: c.backImage ?? null,
  }));
  if (!cards.length) return null;
  const ed = detail?.editions?.[0];
  const when = ed?.productSpecs?.find((s) => /release/i.test(s.label))?.value;
  const code = cards.find((c) => c.idCode)?.idCode.match(/^[A-Z0-9]+/i)?.[0] ?? null;
  return { ...meta, cards, cover: ed?.heroBoxImage ? lightImage(ed.heroBoxImage) : null, releasedOn: releaseMonth(when), code };
}

export async function syncKayou(opts: { load?: Loader; delayMs?: number; maxSeries?: number } = {}) {
  const load = opts.load ?? fetchLoader;
  const delay = opts.delayMs ?? 2000;
  const stats = { game: "kayou", series: 0, cards: 0, new: 0, blocked: false };
  const list = parseIps(await load(`${BASE}/ip-collections`));
  await sleep(delay);
  let todo = opts.maxSeries ? list.slice(0, opts.maxSeries) : list;
  todo = todo.filter((s) => KAYOU_IPS[s.ip] != null);
  for (const meta of todo) {
    try {
      const url = `${BASE}/series/${meta.id}`;
      const series = parseSeriesPage(await load(url), meta);
      await sleep(delay);
      if (!series) continue;
      const game = KAYOU_IPS[series.ip];
      if (!KAYOU_GAMES.has(game)) throw new Error(`juego ${game} sin registrar en KAYOU_GAMES`);
      await pool.query(
        "insert into games (id, name, display_name, enabled) values ($1, $2, $2, true) on conflict (id) do update set enabled = true",
        [game, kayouGameName(series.ip)],
      );
      const { rows } = await pool.query<{ product_id: number }>(
        `with ins as (insert into jp_products (source, card_key, product_id) values ('kayou-set', $1, nextval('jp_product_ids'))
                      on conflict do nothing returning product_id)
         select product_id from ins union all
         select product_id from jp_products where source = 'kayou-set' and card_key = $1`, [series.id]);
      const setId = KAYOU_SET_BASE + (rows[0].product_id - SEQ_BASE);
      await pool.query(
        `insert into sets (id, game_id, name, abbreviation, published_on, cover_url) values ($1, $2, $3, $4, $5, $6)
         on conflict (id) do update set name = excluded.name, abbreviation = excluded.abbreviation,
           published_on = coalesce(excluded.published_on, sets.published_on), cover_url = coalesce(excluded.cover_url, sets.cover_url), updated_at = now()`,
        [setId, game, kayouSetName(series.section, series.title), series.code, series.releasedOn, series.cover],
      );
      const cards: OfficialCard[] = series.cards.map((c) => ({
        key: `${series.id}/${c.id}`, number: c.idCode, rarity: c.rarity.replace(/※/g, "").trim(), type: "", name: c.name, image: lightImage(c.image),
      }));
      stats.new += await upsertCards("kayou", game, cards, setId, (c) => c.name, url);
      stats.series++;
      stats.cards += cards.length;
      console.log(`  ${series.ip} - ${kayouSetName(series.section, series.title)}: ${cards.length} cartas`);
    } catch (e) {
      if (e instanceof Blocked) {
        console.log(`El sitio de Kayou nos frenó (${e.message}): nos detenemos aquí.`);
        stats.blocked = true;
        break;
      }
      console.error(`  falló la serie ${meta.id}:`, (e as Error).message);
    }
  }
  return stats;
}
