// SEO: la web es una app de una sola página, así que buscadores y vistas previas de links (WhatsApp, Facebook)
// verían siempre el mismo título. Aquí se arma el HTML inicial de cada carta y set con su propio título,
// descripción e imagen, y el mapa del sitio con las cartas y sets.
import { readFileSync } from "node:fs";
import { pool } from "./db.js";
import { BRAND } from "./brand.js";

export const SITE = (process.env.PUBLIC_SITE_URL ?? "https://micolector.vercel.app").replace(/\/$/, "");
const SITEMAP_CARDS = 30000;

let template: string | null = null;
/** El index.html de la web; en Vercel va junto a la función. Sin él se usa uno mínimo. */
export function pageTemplate(): string {
  if (template !== null) return template;
  const candidates = [process.env.SEO_TEMPLATE, new URL("./index.html", import.meta.url).pathname].filter(Boolean) as string[];
  for (const file of candidates) {
    try {
      return (template = readFileSync(file, "utf8"));
    } catch {
      // sigue con el siguiente
    }
  }
  return (template = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>${BRAND}</title></head><body><div id="root"></div></body></html>`);
}
export function setPageTemplate(html: string | null) {
  template = html;
}

export const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export interface PageMeta { title: string; description: string; path: string; image?: string | null; jsonLd?: object }

/** Cambia título y metas del index.html por los de la página. */
export function renderPage(html: string, m: PageMeta): string {
  const url = SITE + m.path;
  const tags = [
    `<title>${escapeHtml(m.title)}</title>`,
    `<meta name="description" content="${escapeHtml(m.description)}">`,
    `<link rel="canonical" href="${escapeHtml(url)}">`,
    `<meta property="og:title" content="${escapeHtml(m.title)}">`,
    `<meta property="og:description" content="${escapeHtml(m.description)}">`,
    `<meta property="og:url" content="${escapeHtml(url)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="${BRAND}">`,
    `<meta property="og:locale" content="es_MX">`,
    m.image ? `<meta property="og:image" content="${escapeHtml(m.image)}">` : "",
    `<meta name="twitter:card" content="${m.image ? "summary_large_image" : "summary"}">`,
    m.jsonLd ? `<script type="application/ld+json">${JSON.stringify(m.jsonLd).replace(/</g, "\\u003c")}</script>` : "",
  ].join("");
  const clean = html
    .replace(/<title>[^<]*<\/title>/, "")
    .replace(/<meta (name="description"|property="og:[a-z_:]+"|name="twitter:[a-z]+")[^>]*>/g, "")
    .replace(/<link rel="canonical"[^>]*>/g, "");
  return clean.replace(/<head>/, `<head>${tags}`);
}

const usd = (v: number) => `US$${v.toFixed(2)}`;
const mxn = (v: number) => `$${Math.round(v).toLocaleString("es-MX")} MXN`;

async function mxnRate(): Promise<number | null> {
  const { rows } = await pool.query("select rate from fx_rates where currency = 'MXN'");
  return rows[0] ? Number(rows[0].rate) : null;
}

export async function cardMeta(id: number): Promise<PageMeta | null> {
  const { rows } = await pool.query(
    `select p.id, p.name, p.number, p.image_url, p.main_market, p.main_change_pct,
            s.name as set_name, g.display_name as game_name
     from products p join sets s on s.id = p.set_id join games g on g.id = p.game_id where p.id = $1`,
    [id],
  );
  const c = rows[0];
  if (!c) return null;
  const rate = await mxnRate();
  const market = c.main_market == null ? null : Number(c.main_market);
  const label = `${c.name}${c.number ? ` ${c.number}` : ""}`;
  const price = market == null ? null : rate ? `${mxn(market * rate)} (${usd(market)})` : usd(market);
  const pct = c.main_change_pct == null ? null : Number(c.main_change_pct);
  const change = pct == null ? "" : ` ${pct >= 0 ? "Subió" : "Bajó"} ${Math.abs(pct).toFixed(1)}% en la semana.`;
  const description = price
    ? `Precio de ${label} (${c.set_name}, ${c.game_name}): ${price}.${change} Historial semanal y valor de tu colección en ${BRAND}.`
    : `${label} de ${c.set_name} (${c.game_name}): precio e historial semanal en ${BRAND}.`;
  return {
    title: `${label} · ${c.set_name} · precio | ${BRAND}`,
    description,
    path: `/card/${c.id}`,
    image: c.image_url,
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "Product",
      name: label,
      category: `${c.game_name} · ${c.set_name}`,
      ...(c.image_url ? { image: c.image_url } : {}),
      ...(market != null
        ? { offers: { "@type": "AggregateOffer", priceCurrency: "USD", lowPrice: market.toFixed(2), highPrice: market.toFixed(2), offerCount: 1 } }
        : {}),
    },
  };
}

export async function setMeta(id: number): Promise<PageMeta | null> {
  const { rows } = await pool.query(
    `select s.id, s.name, g.display_name as game_name, ss.value,
            (select count(*)::int from products p where p.set_id = s.id and p.is_card) as cards,
            (select p.image_url from products p where p.set_id = s.id and p.image_url is not null
              order by p.main_market desc nulls last limit 1) as image_url
     from sets s join games g on g.id = s.game_id left join set_stats ss on ss.set_id = s.id where s.id = $1`,
    [id],
  );
  const st = rows[0];
  if (!st) return null;
  const rate = await mxnRate();
  const value = st.value == null ? null : Number(st.value);
  const worth = value == null ? "" : ` Valor del set completo: ${rate ? mxn(value * rate) : usd(value)}.`;
  return {
    title: `${st.name} (${st.game_name}) · precios de cartas | ${BRAND}`,
    description: `Precios de las ${st.cards} cartas de ${st.name} de ${st.game_name}.${worth} Ordena por precio, número o cambio semanal.`,
    path: `/set/${st.id}`,
    image: st.image_url,
  };
}

/** Mapa del sitio: páginas fijas, todos los sets y las cartas más valiosas (límite de 50,000 URLs). */
export async function sitemap(): Promise<string> {
  const [sets, cards] = await Promise.all([
    pool.query("select id from sets order by published_on desc nulls last"),
    pool.query("select id from products where main_market is not null order by main_market desc limit $1", [SITEMAP_CARDS]),
  ]);
  const urls = [
    "/", "/buscar", "/planes",
    ...sets.rows.map((r) => `/set/${r.id}`),
    ...cards.rows.map((r) => `/card/${r.id}`),
  ];
  const body = urls.map((u) => `<url><loc>${SITE}${u}</loc></url>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}
