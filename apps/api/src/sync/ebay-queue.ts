// Fila de cartas por consultar en eBay y cómo se guarda cada resultado. La usan el trabajo de GitHub (fetch, sin sesión)
// y el script de la PC (navegador con la cuenta de eBay del proyecto). Si eBay bloquea, pide verificación o manda a
// iniciar sesión, nos detenemos: no se evade.
import { pool } from "../db.js";
import { migrate } from "../migrate.js";
import { average, ebayQuery, isChallenge, keepSale, type Lang, parseSold, type Sale, soldUrl, STALE_DAYS } from "../ebay.js";

/** Lo que regresa la página de vendidas: su HTML, la URL final (tras redirecciones) y el código HTTP. */
export interface Page { html: string; url: string; status: number }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function runQueue(opts: { limit: number; delayMs: () => number; load: (url: string) => Promise<Page> }) {
  await migrate();
  // Las cartas de los portafolios también entran a la fila.
  await pool.query(
    `insert into ebay_sales (product_id, lang)
     select distinct i.product_id, case when p.game_id = 85 then 'jp' else 'en' end
     from portfolio_items i join products p on p.id = i.product_id
     on conflict do nothing`,
  );
  const { rows } = await pool.query(
    `select e.product_id, e.lang, p.name, p.number, s.name as set_name
     from ebay_sales e join products p on p.id = e.product_id join sets s on s.id = p.set_id
     where e.fetched_at is null or e.fetched_at < now() - ($1::int * interval '1 day')
        or (e.status in ('error','blocked') and e.fetched_at < now() - interval '6 hours')
     order by e.fetched_at nulls first, e.requested_at desc
     limit $2`,
    [STALE_DAYS, opts.limit],
  );
  // Desde México eBay muestra pesos: se pasan a dólares con el tipo de cambio que ya guardamos.
  const fx = await pool.query<{ rate: number }>("select rate::float8 as rate from fx_rates where currency = 'MXN'");
  const mxnPerUsd = fx.rows[0]?.rate ?? null;
  console.log(`eBay: ${rows.length} por consultar`);
  let ok = 0, none = 0, blocked = false;
  for (const [i, r] of rows.entries()) {
    const lang = r.lang as Lang;
    const query = ebayQuery(r.name, r.number, r.set_name, lang);
    let status = "error";
    let sales: Sale[] = [];
    try {
      const page = await opts.load(soldUrl(query));
      if (page.status === 403 || page.status === 429 || isChallenge(page.html, page.url)) {
        await pool.query("update ebay_sales set status = 'blocked', fetched_at = now(), query = $2 where product_id = $1 and lang = $3", [r.product_id, query, lang]);
        console.log(`eBay respondió ${page.status} / verificación / inicio de sesión: nos detenemos aquí (${i} consultadas).`);
        blocked = true;
        break;
      }
      if (page.status >= 200 && page.status < 300) {
        sales = parseSold(page.html, mxnPerUsd).filter((x) => keepSale(x.title, lang, r.name, r.set_name));
        status = sales.length ? "ok" : "none";
      }
    } catch (e) {
      console.log("Error:", (e as Error).message);
    }
    await pool.query(
      `update ebay_sales set status = $2, query = $3, sales = $4::jsonb, avg_price = $5, fetched_at = now() where product_id = $1 and lang = $6`,
      [r.product_id, status, query, JSON.stringify(sales.slice(0, 10)), average(sales), lang],
    );
    if (status === "ok") ok++; else if (status === "none") none++;
    if (i < rows.length - 1) await sleep(opts.delayMs());
  }
  console.log(`eBay listo: ${ok} con ventas, ${none} sin ventas.`);
  return { ok, none, blocked };
}
