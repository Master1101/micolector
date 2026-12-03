// Consulta las ventas de eBay de las cartas pedidas (fichas abiertas y portafolios). Uso: npm run ebay -- --limit 120
// Va despacio (una consulta cada pocos segundos), se identifica, y si eBay bloquea o pide verificación se detiene.
import { pool } from "../db.js";
import { migrate } from "../migrate.js";
import { average, ebayQuery, isChallenge, keepSale, type Lang, parseSold, soldUrl, STALE_DAYS } from "../ebay.js";

const arg = (k: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
const LIMIT = Math.min(Number(arg("--limit") ?? 120), 500);
const DELAY_MS = Number(process.env.EBAY_DELAY_MS ?? 4000);
const UA = "Mozilla/5.0 (compatible; MiColectorBot/1.0; +https://micolector.vercel.app)";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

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
  [STALE_DAYS, LIMIT],
);
console.log(`eBay: ${rows.length} por consultar`);
let ok = 0, none = 0;
for (const [i, r] of rows.entries()) {
  const lang = r.lang as Lang;
  const query = ebayQuery(r.name, r.number, r.set_name, lang);
  let status = "error";
  let sales: ReturnType<typeof parseSold> = [];
  try {
    const res = await fetch(soldUrl(query), { headers: { "user-agent": UA, "accept-language": "en-US,en;q=0.9" } });
    const html = await res.text();
    if (res.status === 403 || res.status === 429 || isChallenge(html, res.url)) {
      await pool.query("update ebay_sales set status = 'blocked', fetched_at = now(), query = $2 where product_id = $1 and lang = $3", [r.product_id, query, lang]);
      console.log(`eBay respondió ${res.status} / verificación: nos detenemos aquí (${i} consultadas).`);
      break;
    }
    if (res.ok) {
      sales = parseSold(html).filter((x) => keepSale(x.title, lang, r.name));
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
  await sleep(DELAY_MS);
}
console.log(`eBay listo: ${ok} con ventas, ${none} sin ventas.`);
await pool.end();
