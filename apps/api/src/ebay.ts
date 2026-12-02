// Promedio de las últimas 3 ventas en eBay. Lectura para la app (solo nuestra BD) y el lector de la página de
// vendidas de eBay que usa el trabajo programado. Si eBay bloquea o pide verificación, nos detenemos: no se evade.
import { pool } from "./db.js";

export const STALE_DAYS = 7;
export const SALES = 3;

export interface Sale { price: number; date: string | null; title: string }

/** Texto de búsqueda: nombre sin paréntesis + número (o el set si no tiene número). Igual que el botón de la ficha. */
export function ebayQuery(name: string, number: string | null, setName: string) {
  return [name.replace(/\s*\(.*?\)\s*/g, " ").replace(/\s+/g, " ").trim(), number || setName].join(" ");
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
export function isChallenge(html: string) {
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
export async function getEbay(productId: number) {
  const { rows } = await pool.query(
    `insert into ebay_sales (product_id) select id from products where id = $1
     on conflict (product_id) do update set requested_at = now()
     returning status, avg_price::float8 as avg, sales, fetched_at, query`,
    [productId],
  );
  const r = rows[0];
  if (!r) return null;
  return { status: r.status as string, avg: r.avg as number | null, sales: (r.sales as Sale[]).slice(0, SALES), fetched_at: r.fetched_at, query: r.query };
}
