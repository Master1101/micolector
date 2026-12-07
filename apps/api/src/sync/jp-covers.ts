// Portadas de los sets japoneses oficiales: la foto del producto (sobre, caja o deck) que cada sitio oficial
// enseña en su lista de productos, buscada por el código del set ("【OP-18】", "[FB11]") o, si no trae código,
// por su nombre en japonés. Los sets sin producto propio (promos, cartas de eventos) se quedan sin portada y
// la app enseña un abanico de 3 de sus cartas. Lectura pública y lenta; si el sitio bloquea, nos detenemos.
import { pool } from "../db.js";
import { BANDAI, parseSeriesAny, setKey } from "./jp-bandai.js";
import { Blocked, decode, fetchLoader, type Loader, parseSeries, productLink, type Series, SET_OFFSET, sleep, text } from "./jp-onepiece.js";

export interface Candidate { image: string; text: string }

// Imágenes del sitio que no son productos (iconos, logos, botones, relleno de carga diferida).
const NOT_PRODUCT = /\/common\/|ico_|icon|logo|noimage|thumbnail_sq|bnr|btn_|\/tit_|\/headline\/|\.svg|\/card\//i;

/** Productos de una página: cada imagen con el texto que la acompaña (su alt y lo que sigue hasta la siguiente imagen). */
export function parseCandidates(html: string, pageUrl: string): Candidate[] {
  const tags = [...html.matchAll(/<img\b[^>]*>/g)];
  const out: Candidate[] = [];
  tags.forEach((tag, i) => {
    const src = tag[0].match(/data-src="([^"]+)"/)?.[1] ?? tag[0].match(/\ssrc="([^"]+)"/)?.[1];
    if (!src || NOT_PRODUCT.test(src) || !/\.(png|jpe?g|webp)(\?|$)/i.test(src)) return;
    const alt = tag[0].match(/alt="([^"]*)"/)?.[1] ?? "";
    const end = tags[i + 1]?.index ?? html.length;
    const after = html.slice(tag.index! + tag[0].length, Math.min(end, tag.index! + tag[0].length + 1500));
    const t = `${text(alt)} ${text(after)}`.trim().slice(0, 300);
    if (!t) return;
    out.push({ image: new URL(decode(src), pageUrl).href, text: t });
  });
  return out;
}

/** Texto comparable: ancho normal, minúsculas, sin espacios ni signos (deja letras de cualquier idioma y números). */
const norm = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
// Tipo de producto al inicio del nombre de la serie: no ayuda a encontrarla por nombre.
const KIND = /^(ブースターパック|エクストラブースター|プレミアムブースター|テーマブースター|アドバンスブースター|リブートブースター|スタートデッキ(ex)?|スターターデッキ|アドバンスドデッキ|アドバンスデッキ|アルティメットデッキ|リミテッドカードパック|リミテッドカードセット)/;
// Series que juntan cartas sueltas: no tienen un producto que sirva de portada.
const NO_COVER = /プロモ|promo|限定商品|基本カード|特典|景品|大会|イベント|物販/i;
// Productos que no son el set (fundas, tapetes, cajas para guardar, sets de evento).
const ACCESSORY = /スリーブ|プレイマット|デッキケース|ストレージ|カードケース|ローダー|スペシャルセット|sleeve|playmat|deck ?case/i;
// Entre varios del mismo tipo, mejor el sobre o el deck que se vende suelto.
const MAIN = /ブースターパック|スタートデッキ|スターターデッキ|エクストラブースター|booster pack|start(er)? deck/i;
const DECK = /デッキ|deck/i;

/** Códigos tipo set en un texto ("OP-18", "FB11", "UA01ST"), como clave comparable. */
const codesIn = (s: string) => new Set([...s.normalize("NFKC").toUpperCase().matchAll(/[A-Z]{1,5}-?\d{1,3}[A-Z]{0,3}/g)].map((m) => setKey(m[0])));

/** La portada de una serie entre los productos de su sitio, o null. */
export function matchCover(seriesName: string, all: Candidate[]): string | null {
  const raw = decode(seriesName).replace(/<[^>]*>/g, " ");
  if (NO_COVER.test(raw)) return null;
  const code = raw.match(/[[【]\s*([A-Z]+-?\d+[A-Z]*)\s*[\]】]/)?.[1];
  const deck = code ? /ST$|^ST|^FS/i.test(code) || DECK.test(raw) : DECK.test(raw);
  const candidates = all.filter((c) => !ACCESSORY.test(c.text));
  // El tipo con que el sitio nombra la serie ("テーマブースター"): el producto que lo repite es el bueno.
  const kind = raw.trim().split(/[\s\u3000]+/)[0];
  const own = KIND.test(norm(kind)) ? kind : null;
  const pick = (hits: Candidate[]) =>
    (hits.find((c) => own && c.text.includes(own)) ?? hits.find((c) => DECK.test(c.text) === deck && MAIN.test(c.text))
      ?? hits.find((c) => DECK.test(c.text) === deck) ?? hits[0]).image;
  // Con código: el primer producto que lo trae, mejor si es del mismo tipo (sobre o deck).
  if (code) {
    const key = setKey(code);
    const hits = candidates.filter((c) => codesIn(c.text).has(key));
    if (hits.length) return pick(hits);
  }
  // Por nombre: el producto cuyo texto contiene el nombre de la serie, del mismo tipo y sin un "Vol." que la serie no tenga.
  const full = norm(raw.replace(/[[【][^\]】]*[\]】]/g, "").trim().replace(/^\S+\s+/, (w) => (KIND.test(norm(w)) ? "" : w)));
  const vol = full.match(/vol(\d+)$/)?.[1];
  const name = full.replace(/vol\d+$/, "");
  if (name.length < 2) return null;
  const precious = /^PC/i.test(code ?? "");
  const hits = candidates.filter((c) => {
    const t = norm(c.text);
    if (!t.includes(name)) return false;
    // "Vol.2" en cualquier parte del texto (a veces va antes del nombre); las プレシャス solo para sus series (PC01BT).
    const vols = [...t.matchAll(/vol(\d+)/g)].map((m) => m[1]);
    if (vol ? !vols.includes(vol) : vols.length) return false;
    return precious === /プレシャス|precious/i.test(c.text);
  });
  // Mejor el que no agrega nada tras el nombre ("まどか☆マギカ" y no "まどか☆マギカ Magia Exedra").
  const exact = hits.filter((c) => {
    const t = norm(c.text);
    return /^($|vol\d+|ブースター|スタート|デッキ|構築済み|その他|発売日|booster|start)/.test(t.slice(t.indexOf(name) + name.length));
  });
  if (exact.length) return pick(exact);
  return hits.length ? pick(hits) : null;
}

/** Productos de las páginas de un sitio; sigue "?page=N" mientras salgan productos nuevos. */
async function loadCandidates(load: Loader, pages: string[], delay: number) {
  const out: Candidate[] = [];
  const seen = new Set<string>();
  for (const url of pages) {
    for (let page = 1; page <= 15; page++) {
      const u = url.includes("{page}") ? url.replace("{page}", String(page)) : url;
      const found = parseCandidates(await load(u), u).filter((c) => !seen.has(c.image));
      await sleep(delay);
      found.forEach((c) => { seen.add(c.image); out.push(c); });
      if (!url.includes("{page}") || !found.length) break;
    }
  }
  return out;
}

const PRODUCTS: Record<string, string[]> = {
  digimon: ["https://digimoncard.com/products/"],
  dbfw: ["https://www.dbs-cardgame.com/fw/jp/products/?page={page}"],
  unionarena: ["https://www.unionarena-tcg.com/jp/products/"],
  gundam: ["https://www.gundam-gcg.com/jp/products/list.php?page={page}"],
};

/** Guarda la portada de un set japonés si encontramos una (no borra la que ya tenía). */
async function saveCover(seriesId: number, url: string | null) {
  if (!url) return 0;
  const r = await pool.query("update sets set cover_url = $2 where id = $1 and cover_url is distinct from $2", [SET_OFFSET + seriesId, url]);
  return r.rowCount ?? 0;
}

const OP = "https://www.onepiece-cardgame.com";

/** One Piece: la lista de cartas de cada serie liga a la página de su producto; ahí está la foto del producto. */
export function onePieceCover(productHtml: string, productPath: string): string | null {
  const img = [...productHtml.matchAll(/<img\b[^>]*>/g)].map((m) => m[0])
    .find((t) => /alt="[^"]*(商品画像|パック画像)/.test(t) || /img_item01\./.test(t));
  const src = img && (img.match(/data-src="([^"]+)"/)?.[1] ?? img.match(/\ssrc="([^"]+)"/)?.[1]);
  if (src && !/noimage|thumbnail_sq/.test(src)) return new URL(decode(src), `${OP}${productPath}`).href;
  // Páginas viejas (/products/boosters/op01.php): la foto es /images/products/boosters/op01/img_thumbnail.png.
  const old = productPath.match(/^\/products\/([a-z0-9_-]+\/[a-z0-9_-]+)\.php$/i);
  return old ? `${OP}/images/products/${old[1]}/img_thumbnail.png` : null;
}

async function exists(url: string) {
  try {
    const r = await fetch(url, { method: "HEAD", headers: { "user-agent": "TCGHitsBot/1.0 (+https://micolector.ogcmaster11.workers.dev)" } });
    return r.ok && /^image\//.test(r.headers.get("content-type") ?? "");
  } catch {
    return false;
  }
}

/** Busca portadas de los sets japoneses. Con onlyMissing solo los que aún no tienen. */
export async function syncJapanCovers(opts: { load?: Loader; delayMs?: number; onlyMissing?: boolean; only?: string[] } = {}) {
  const load = opts.load ?? fetchLoader;
  const delay = opts.delayMs ?? 1500;
  const have = new Set((await pool.query<{ id: string }>("select id from sets where id >= $1 and cover_url is not null", [SET_OFFSET])).rows.map((r) => Number(r.id)));
  const exist = new Set((await pool.query<{ id: string }>("select id from sets where id >= $1", [SET_OFFSET])).rows.map((r) => Number(r.id)));
  const wanted = (s: Series) => !NO_COVER.test(s.name) && exist.has(SET_OFFSET + s.id) && !(opts.onlyMissing && have.has(SET_OFFSET + s.id));
  const stats: Record<string, { series: number; covers: number; blocked?: boolean }> = {};

  if (!opts.only || opts.only.includes("onepiece")) {
    const st = (stats.onepiece = { series: 0, covers: 0 } as { series: number; covers: number; blocked?: boolean });
    try {
      const series = parseSeries(await load(`${OP}/cardlist/`)).filter(wanted);
      await sleep(delay);
      // Primero la lista de productos (trae el código en el título); si no está ahí, la página del producto que liga la serie.
      const candidates = series.length
        ? await loadCandidates(load, [`${OP}/products/?subcategory=boosters&page={page}`, `${OP}/products/?subcategory=decks&page={page}`], delay)
        : [];
      for (const s of series) {
        st.series++;
        try {
          let url = matchCover(s.name, candidates);
          if (!url) {
            const link = productLink(await load(`${OP}/cardlist/?series=${s.id}`));
            await sleep(delay);
            if (!link) continue;
            url = onePieceCover(await load(`${OP}${link}`), link);
            await sleep(delay);
            if (url && /img_thumbnail\.png$/.test(url) && !(await exists(url))) url = null;
          }
          st.covers += await saveCover(s.id, url);
        } catch (e) {
          if (e instanceof Blocked) throw e;
          console.error(`  onepiece: falló la serie ${s.id}:`, (e as Error).message);
        }
      }
    } catch (e) {
      if (!(e instanceof Blocked)) throw e;
      st.blocked = true;
      console.log(`onepiece: el sitio nos frenó (${e.message}).`);
    }
  }

  for (const src of BANDAI) {
    if (opts.only && !opts.only.includes(src.key)) continue;
    const st = (stats[src.key] = { series: 0, covers: 0 } as { series: number; covers: number; blocked?: boolean });
    try {
      const series = parseSeriesAny(await load(src.index)).filter(wanted);
      await sleep(delay);
      if (!series.length) continue;
      const candidates = await loadCandidates(load, PRODUCTS[src.key] ?? [], delay);
      for (const s of series) {
        st.series++;
        st.covers += await saveCover(s.id, matchCover(s.name, candidates));
      }
    } catch (e) {
      if (!(e instanceof Blocked)) {
        console.error(`${src.key}: falló`, (e as Error).message);
        continue;
      }
      st.blocked = true;
      console.log(`${src.key}: el sitio nos frenó (${e.message}).`);
    }
  }
  return stats;
}
