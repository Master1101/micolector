// Fila de cartas por consultar en eBay y cómo se guarda cada resultado. La usan el trabajo de GitHub (fetch, sin sesión),
// el script de la PC y el navegador de Claude con la sesión de eBay (vía /ebay/queue y /ebay/results).
// Si eBay bloquea, pide verificación o manda a iniciar sesión, nos detenemos: no se evade.
import { pool } from "../db.js";
import { migrate } from "../migrate.js";
import { HISTORY_MIN_MARKET } from "./derived.js";
import { average, EBAY_PRICED_GAMES, ebayQuery, type Grade, gradeLabel, JP_ONLY_GAMES, isChallenge, keepSale, type Lang, parseSold, type Sale, soldUrl, STALE_DAYS } from "../ebay.js";

/** Lo que regresa la página de vendidas: su HTML, la URL final (tras redirecciones) y el código HTTP. */
export interface Page { html: string; url: string; status: number }
export interface QueueItem { product_id: number; lang: Lang; grade: Grade; name: string; number: string | null; set_name: string; query: string; url: string }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Rarezas altas de los juegos japoneses de lista oficial (SR, SEC, SP, UR...) y sus versiones alternas / manga. */
const RARE_JP = `(p.rarity ~* '^(SR|SEC|SP|SCR|UR|PR|P-?SR|SR\\+|SEC\\+|UR\\+)' or p.name ~* 'alternate art|parallel|manga|wanted')`;

/**
 * Cartas por consultar en eBay cuyas ventas faltan o tienen más de una semana, en este orden:
 * 0) las de portafolios (sueltas y PSA con su grado), 1) fichas que alguien abrió, 2) relleno: japonesas raras
 * de los juegos sin TCGplayer, de los sets más nuevos primero.
 */
export async function pickQueue(limit: number): Promise<QueueItem[]> {
  // Portafolios: la variante "PSA 10" pide la certificada; cualquier otra, la suelta.
  await pool.query(
    `insert into ebay_sales (product_id, lang, grade, priority)
     select distinct i.product_id, case when p.game_id = any($1::int[]) then 'jp' else 'en' end,
            case when i.sub_type ~* '^PSA ?([1-9]|10)$' then 'psa' || substring(i.sub_type from '([0-9]+)$') else '' end, 0
     from portfolio_items i join products p on p.id = i.product_id
     where i.sub_type !~* '^PSA' or i.sub_type ~* '^PSA ?([1-9]|10)$'
     on conflict (product_id, lang, grade) do update set priority = 0 where ebay_sales.priority > 0`,
    [[...JP_ONLY_GAMES]],
  );
  await pool.query(
    `insert into ebay_sales (product_id, lang, grade, priority, requested_at)
     select p.id, 'jp', '', 2, coalesce(s.published_on::timestamptz, 'epoch')
     from products p join sets s on s.id = p.set_id
     where p.game_id = any($1::int[]) and p.is_card and ${RARE_JP}
       -- Las que ya tienen precio de PriceCharting no necesitan relleno de eBay.
       and not exists (select 1 from prices_current pc where pc.product_id = p.id and pc.sub_type = 'Normal' and pc.source = 'pricecharting')
     on conflict do nothing`,
    [[...EBAY_PRICED_GAMES]],
  );
  const { rows } = await pool.query(
    `select e.product_id, e.lang, e.grade, p.name, p.number, s.name as set_name
     from ebay_sales e join products p on p.id = e.product_id join sets s on s.id = p.set_id
     where (e.fetched_at is null or e.fetched_at < now() - ($1::int * interval '1 day')
        or (e.status in ('error','blocked') and e.fetched_at < now() - interval '6 hours'))
       -- Grados que ya leyó PriceCharting (sus ventas viven en esta misma fila) no se buscan en eBay.
       and not (e.grade <> '' and exists (select 1 from prices_current pc where pc.product_id = e.product_id
                 and pc.source = 'pricecharting' and pc.sub_type = 'PSA ' || substr(e.grade, 4)
                 and pc.updated_at > now() - interval '45 days'))
       and not (e.grade <> '' and coalesce(e.query, '') = 'pricecharting' and coalesce(e.fetched_at, 'epoch') > now() - interval '45 days')
     order by e.priority, e.fetched_at nulls first, e.requested_at desc
     limit $2`,
    [STALE_DAYS, limit],
  );
  return rows.map((r) => {
    const query = ebayQuery(r.name, r.number, r.set_name, r.lang, r.grade);
    return { product_id: r.product_id, lang: r.lang, grade: r.grade, name: r.name, number: r.number, set_name: r.set_name, query, url: soldUrl(query) };
  });
}

/** Tipo de cambio guardado (pesos por dólar): desde México eBay muestra pesos. */
export async function mxnRate() {
  const fx = await pool.query<{ rate: number }>("select rate::float8 as rate from fx_rates where currency = 'MXN'");
  return fx.rows[0]?.rate ?? null;
}

type Key = Pick<QueueItem, "product_id" | "lang" | "grade" | "query">;

/** Juego en inglés (TCGplayer) de cada juego japonés: su precio sirve de referencia para la versión japonesa. */
const EN_OF_JP: Record<number, number> = { 85: 3, 1063: 63, 1068: 68, 1080: 80, 1081: 81, 1086: 86 };
const ALT_NAME = /alternate art|parallel/i;
/** Número comparable entre idiomas en SQL (igual que numberKey): sin rareza pegada ni prefijo "UA01ST/". */
const NUMBER_KEY = (col: string) => `regexp_replace(upper(split_part(trim(${col}), ' ', 1)), '^[A-Z0-9]+/', '')`;

/**
 * Tope de precio para una venta de la versión normal de una carta japonesa (suelta o PSA), o null si no hay referencia.
 * Las alternas, paralelas y premios de torneo muchas veces se anuncian sin decirlo, pero se notan en el precio:
 * - la normal no puede valer lo mismo o más que su alterna japonesa del mismo grado (misma carta, mismo número);
 * - suelta: ni más de 5 veces (y US$10 arriba) la normal en inglés de TCGplayer;
 * - PSA: ni más de 20 veces (y US$100 arriba) esa misma normal en inglés sin certificar.
 */
export async function normalCeiling(productId: number, grade: Grade = ""): Promise<number | null> {
  const { rows } = await pool.query<{ game_id: number; number: string | null; name: string }>(
    "select game_id, number, name from products where id = $1", [productId]);
  const p = rows[0];
  if (!p?.number || !JP_ONLY_GAMES.has(p.game_id) || ALT_NAME.test(p.name) || /\(/.test(p.name)) return null;
  const { rows: ref } = await pool.query<{ jp_alt: number | null; en_normal: number | null }>(
    `select
       (case when $4 = '' then
          (select min(main_market)::float8 from products where game_id = $1 and is_card and main_market > 0
             and name ~* 'alternate art|parallel' and ${NUMBER_KEY("number")} = ${NUMBER_KEY("$2")})
        else
          (select min(pc.market)::float8 from products a join prices_current pc on pc.product_id = a.id
             and pc.sub_type = $5 and pc.source = 'ebay' and pc.market > 0
           where a.game_id = $1 and a.is_card and a.name ~* 'alternate art|parallel'
             and ${NUMBER_KEY("a.number")} = ${NUMBER_KEY("$2")})
        end) as jp_alt,
       (select min(main_market)::float8 from products where game_id = $3 and is_card and main_market > 0
          and name not like '%(%' and ${NUMBER_KEY("number")} = ${NUMBER_KEY("$2")}) as en_normal`,
    [p.game_id, p.number, EN_OF_JP[p.game_id] ?? -1, grade, gradeLabel(grade)],
  );
  const en = ref[0]?.en_normal;
  const enCap = en == null ? null : grade ? Math.max(en * 20, en + 100) : Math.max(en * 5, en + 10);
  const caps = [ref[0]?.jp_alt, enCap].filter((x): x is number => x != null && x > 0);
  return caps.length ? Math.min(...caps) : null;
}

/** Quita las ventas de la versión normal japonesa que por su precio son de una alterna o un premio. */
export async function dropByPrice(productId: number, lang: Lang, grade: Grade, sales: Sale[]) {
  if (lang !== "jp" || sales.length === 0) return sales;
  const cap = await normalCeiling(productId, grade);
  return cap == null ? sales : sales.filter((s) => s.price < cap);
}

/** Quita el precio de eBay de una carta (Normal o "PSA 10"...) cuando ya no tiene ventas válidas. */
async function clearPrice(productId: number, grade: Grade) {
  const subType = grade ? gradeLabel(grade) : "Normal";
  await pool.query("delete from prices_current where product_id = $1 and sub_type = $2 and source = 'ebay'", [productId, subType]);
  await pool.query("delete from price_history where product_id = $1 and sub_type = $2 and source = 'ebay'", [productId, subType]);
  if (grade) return;
  await pool.query(
    `update products set main_sub_type = null, main_market = null, main_change_pct = null, main_listed = false
     where id = $1 and coalesce(main_sub_type, 'Normal') = 'Normal' and not exists
       (select 1 from prices_current pc where pc.product_id = products.id and pc.sub_type = 'Normal')`,
    [productId],
  );
}

/**
 * Vuelve a revisar las ventas guardadas (sueltas y PSA) de las cartas japonesas normales con la regla del precio y el
 * filtro de versión de siempre. Si cambian, se guarda la nueva mediana; si no queda ninguna, ese precio de eBay se quita.
 * Primero las sueltas: el tope de las PSA usa precios de sueltas.
 */
export async function recheckJapanese() {
  const { rows } = await pool.query<{ product_id: number; lang: Lang; grade: Grade; query: string | null; sales: Sale[]; name: string; number: string | null; set_name: string }>(
    `select e.product_id, e.lang, e.grade, e.query, e.sales, p.name, p.number, s.name as set_name
     from ebay_sales e join products p on p.id = e.product_id join sets s on s.id = p.set_id
     where e.lang = 'jp' and e.status = 'ok' and p.game_id = any($1::int[])
       and p.name !~* 'alternate art|parallel'
     order by (e.grade <> ''), e.product_id`,
    [[...JP_ONLY_GAMES]],
  );
  let fixed = 0, cleared = 0;
  for (const r of rows) {
    const kept = await dropByPrice(r.product_id, "jp", r.grade, filterSales(r, r.sales));
    if (kept.length === r.sales.length) continue;
    const subType = r.grade ? gradeLabel(r.grade) : "Normal";
    // Los puntos del historial que salieron de ventas mal empatadas también se van.
    const cap = await normalCeiling(r.product_id, r.grade);
    if (cap != null) {
      await pool.query("delete from price_history where product_id = $1 and sub_type = $2 and source = 'ebay' and market >= $3", [r.product_id, subType, cap]);
    }
    if (kept.length) {
      await saveResult({ product_id: r.product_id, lang: "jp", grade: r.grade, query: r.query ?? "" }, { sales: kept });
      fixed++;
    } else {
      await pool.query(
        "update ebay_sales set status = 'none', sales = '[]'::jsonb, avg_price = null, fetched_at = now() where product_id = $1 and lang = 'jp' and grade = $2",
        [r.product_id, r.grade],
      );
      await clearPrice(r.product_id, r.grade);
      cleared++;
    }
  }
  return { checked: rows.length, fixed, cleared };
}

/**
 * Vuelve a pasar por el filtro las ventas ya guardadas (cuando el filtro cambia, p. ej. las etiquetas de torneo y evento):
 * quita las que ya no son de la carta y vuelve a pedir esa carta a eBay con la búsqueda nueva.
 */
export async function recheckSaved() {
  const { rows } = await pool.query<{ product_id: number; lang: Lang; grade: Grade; query: string | null; sales: Sale[]; name: string; number: string | null; set_name: string }>(
    `select e.product_id, e.lang, e.grade, e.query, e.sales, p.name, p.number, s.name as set_name
     from ebay_sales e join products p on p.id = e.product_id join sets s on s.id = p.set_id
     where e.status = 'ok' order by e.product_id`,
  );
  let fixed = 0, cleared = 0;
  for (const r of rows) {
    const kept = filterSales(r, r.sales);
    if (kept.length === r.sales.length) continue;
    if (kept.length) {
      await saveResult({ product_id: r.product_id, lang: r.lang, grade: r.grade, query: r.query ?? "" }, { sales: kept });
      fixed++;
    } else {
      await pool.query(
        "update ebay_sales set status = 'none', sales = '[]'::jsonb, avg_price = null where product_id = $1 and lang = $2 and grade = $3",
        [r.product_id, r.lang, r.grade],
      );
      await clearPrice(r.product_id, r.grade);
      cleared++;
    }
    // Al frente de la fila para buscarla otra vez con la búsqueda nueva.
    await pool.query("update ebay_sales set fetched_at = null, priority = least(priority, 1) where product_id = $1 and lang = $2 and grade = $3", [r.product_id, r.lang, r.grade]);
  }
  return { checked: rows.length, fixed, cleared };
}

/** Guarda el resultado de una carta: sus ventas ya filtradas (ok / none), o que eBay nos frenó (blocked). */
export async function saveResult(item: Key, result: { blocked: true } | { sales: Sale[] } | { error: true }) {
  const grade = item.grade ?? "";
  if ("sales" in result) result = { sales: await dropByPrice(item.product_id, item.lang, grade, result.sales) };
  if ("blocked" in result) {
    await pool.query("update ebay_sales set status = 'blocked', fetched_at = now(), query = $2 where product_id = $1 and lang = $3 and grade = $4", [item.product_id, item.query, item.lang, grade]);
    return "blocked";
  }
  const sales = "sales" in result ? result.sales : [];
  const status = "error" in result ? "error" : sales.length ? "ok" : "none";
  const avg = average(sales);
  await pool.query(
    `update ebay_sales set status = $2, query = $3, sales = $4::jsonb, avg_price = $5, fetched_at = now() where product_id = $1 and lang = $6 and grade = $7`,
    [item.product_id, status, item.query, JSON.stringify(sales.slice(0, 10)), avg, item.lang, grade],
  );
  if (status === "ok" && avg != null) await applyPrice({ ...item, grade }, avg);
  return status;
}

/**
 * La mediana de eBay pasa a ser un precio más (fuente 'ebay') donde no hay TCGplayer:
 * - certificadas: variante "PSA 10" de cualquier carta (así el portafolio la valúa);
 * - juegos japoneses de lista oficial: variante Normal, que también es su precio principal en listas y sets.
 * Guarda el anterior (si es de hace 5+ días) para el cambio semanal y un punto de historial por semana.
 */
export async function applyPrice(item: Pick<QueueItem, "product_id" | "lang" | "grade">, avg: number) {
  let subType: string | null = item.grade ? gradeLabel(item.grade) : null;
  if (subType) {
    // PSA de PriceCharting (más ventas detrás) manda sobre la mediana de eBay.
    const pc = await pool.query("select 1 from prices_current where product_id = $1 and sub_type = $2 and source = 'pricecharting'", [item.product_id, subType]);
    if (pc.rowCount) return;
  } else {
    const { rows } = await pool.query<{ game_id: number }>("select game_id from products where id = $1", [item.product_id]);
    if (!rows[0] || !EBAY_PRICED_GAMES.has(rows[0].game_id) || item.lang !== "jp") return;
    // Si ya tiene precio de PriceCharting (más ventas detrás), ese manda; las ventas de eBay se quedan en su cuadro.
    const pc = await pool.query("select 1 from prices_current where product_id = $1 and sub_type = 'Normal' and source = 'pricecharting'", [item.product_id]);
    if (pc.rowCount) return;
    subType = "Normal";
  }
  await pool.query(
    `insert into prices_current (product_id, sub_type, source, market, updated_at) values ($1, $2, 'ebay', $3, now())
     on conflict (product_id, sub_type, source) do update set
       market_prev = case when prices_current.updated_at < now() - interval '5 days'
                          then prices_current.market else prices_current.market_prev end,
       market = excluded.market, updated_at = now()`,
    [item.product_id, subType, avg],
  );
  if (avg >= HISTORY_MIN_MARKET) {
    await pool.query(
      `insert into price_history (product_id, sub_type, source, week, market)
       values ($1, $2, 'ebay', date_trunc('week', current_date)::date, $3)
       on conflict (product_id, sub_type, source, week) do update set market = excluded.market`,
      [item.product_id, subType, avg],
    );
  }
  if (!item.grade) {
    await pool.query(
      `update products p set main_sub_type = pc.sub_type, main_market = pc.market, main_change_pct = pc.change_pct, main_listed = false
       from prices_current pc where pc.product_id = p.id and pc.sub_type = 'Normal' and pc.source = 'ebay' and p.id = $1`,
      [item.product_id],
    );
  }
}

/** Filtra las ventas leídas para una carta: idioma, certificadas, lotes y versión. */
export const filterSales = (item: Pick<QueueItem, "lang" | "name" | "number" | "set_name"> & { grade?: Grade }, sales: Sale[]) =>
  sales.filter((x) => keepSale(x.title, item.lang, item.name, item.set_name, item.number, item.grade ?? ""));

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
