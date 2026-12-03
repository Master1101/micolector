// Fila de cartas por consultar en eBay y cómo se guarda cada resultado. La usan el trabajo de GitHub (fetch, sin sesión),
// el script de la PC y el navegador de Claude con la sesión de eBay (vía /ebay/queue y /ebay/results).
// Si eBay bloquea, pide verificación o manda a iniciar sesión, nos detenemos: no se evade.
import { pool } from "../db.js";
import { migrate } from "../migrate.js";
import { average, ebayQuery, JP_ONLY_GAMES, isChallenge, keepSale, type Lang, parseSold, type Sale, soldUrl, STALE_DAYS } from "../ebay.js";

/** Lo que regresa la página de vendidas: su HTML, la URL final (tras redirecciones) y el código HTTP. */
export interface Page { html: string; url: string; status: number }
export interface QueueItem { product_id: number; lang: Lang; name: string; number: string | null; set_name: string; query: string; url: string }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Las cartas pedidas (fichas abiertas y portafolios) cuyas ventas faltan o tienen más de una semana. */
export async function pickQueue(limit: number): Promise<QueueItem[]> {
  await pool.query(
    `insert into ebay_sales (product_id, lang)
     select distinct i.product_id, case when p.game_id = any($1::int[]) then 'jp' else 'en' end
     from portfolio_items i join products p on p.id = i.product_id
     on conflict do nothing`,
    [[...JP_ONLY_GAMES]],
  );
  const { rows } = await pool.query(
    `select e.product_id, e.lang, p.name, p.number, s.name as set_name
     from ebay_sales e join products p on p.id = e.product_id join sets s on s.id = p.set_id
     where e.fetched_at is null or e.fetched_at < now() - ($1::int * interval '1 day')
        or (e.status in ('error','blocked') and e.fetched_at < now() - interval '6 hours')
     order by e.fetched_at nulls first, e.requested_at desc
     limit $2`,
    [STALE_DAYS, limit],
  );
  return rows.map((r) => {
    const query = ebayQuery(r.name, r.number, r.set_name, r.lang);
    return { product_id: r.product_id, lang: r.lang, name: r.name, number: r.number, set_name: r.set_name, query, url: soldUrl(query) };
  });
}

/** Tipo de cambio guardado (pesos por dólar): desde México eBay muestra pesos. */
export async function mxnRate() {
  const fx = await pool.query<{ rate: number }>("select rate::float8 as rate from fx_rates where currency = 'MXN'");
  return fx.rows[0]?.rate ?? null;
}

/** Guarda el resultado de una carta: sus ventas ya filtradas (ok / none), o que eBay nos frenó (blocked). */
export async function saveResult(item: Pick<QueueItem, "product_id" | "lang" | "query">, result: { blocked: true } | { sales: Sale[] } | { error: true }) {
  if ("blocked" in result) {
    await pool.query("update ebay_sales set status = 'blocked', fetched_at = now(), query = $2 where product_id = $1 and lang = $3", [item.product_id, item.query, item.lang]);
    return "blocked";
  }
  const sales = "sales" in result ? result.sales : [];
  const status = "error" in result ? "error" : sales.length ? "ok" : "none";
  await pool.query(
    `update ebay_sales set status = $2, query = $3, sales = $4::jsonb, avg_price = $5, fetched_at = now() where product_id = $1 and lang = $6`,
    [item.product_id, status, item.query, JSON.stringify(sales.slice(0, 10)), average(sales), item.lang],
  );
  return status;
}

/** Filtra las ventas leídas para una carta: idioma, certificadas, lotes y versión. */
export const filterSales = (item: Pick<QueueItem, "lang" | "name" | "number" | "set_name">, sales: Sale[]) =>
  sales.filter((x) => keepSale(x.title, item.lang, item.name, item.set_name, item.number));

export async function runQueue(opts: { limit: number; delayMs: () => number; load: (url: string) => Promise<Page> }) {
  await migrate();
  const items = await pickQueue(opts.limit);
  const mxnPerUsd = await mxnRate();
  console.log(`eBay: ${items.length} por consultar`);
  let ok = 0, none = 0, blocked = false;
  for (const [i, item] of items.entries()) {
    let result: Parameters<typeof saveResult>[1] = { error: true };
    try {
      const page = await opts.load(item.url);
      if (page.status === 403 || page.status === 429 || isChallenge(page.html, page.url)) {
        await saveResult(item, { blocked: true });
        console.log(`eBay respondió ${page.status} / verificación / inicio de sesión: nos detenemos aquí (${i} consultadas).`);
        blocked = true;
        break;
      }
      if (page.status >= 200 && page.status < 300) result = { sales: filterSales(item, parseSold(page.html, mxnPerUsd)) };
    } catch (e) {
      console.log("Error:", (e as Error).message);
    }
    const status = await saveResult(item, result);
    if (status === "ok") ok++; else if (status === "none") none++;
    if (i < items.length - 1) await sleep(opts.delayMs());
  }
  console.log(`eBay listo: ${ok} con ventas, ${none} sin ventas.`);
  return { ok, none, blocked };
}
