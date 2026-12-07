// SEO: la web es una app de una sola página, así que buscadores y vistas previas de links (WhatsApp, Facebook)
// verían siempre el mismo título. Aquí se arma el HTML inicial de cada carta, set y juego con su propio título,
// descripción, imagen, datos estructurados (schema.org) y un resumen en texto (nombre, foto, precio, links), y el
// mapa del sitio con todas las cartas y sus fotos (para Google Imágenes).
//
// Links con nombre: /card/123-charizard-ex-obsidian-flames, /set/45-obsidian-flames, /precios/pokemon.
// Si alguien abre /card/123 (o un nombre viejo), se le manda con 301 al link correcto.
import { readFileSync } from "node:fs";
import { pool } from "./db.js";
import { BRAND } from "./brand.js";
import { cardPath, gamePath, gameSlug, setPath } from "./slug.js";

export const SITE = (process.env.PUBLIC_SITE_URL ?? "https://micolector.ogcmaster11.workers.dev").replace(/\/$/, "");
/** Cartas por archivo del mapa del sitio (Google acepta hasta 50,000; con fotos conviene menos). */
// 2,500 por archivo: armar uno gasta poco CPU (en Cloudflare cada visita tiene 10 ms) y se guarda ya armado.
export const SITEMAP_PAGE = 2500;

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
const e = escapeHtml;

export interface PageMeta {
  title: string;
  description: string;
  path: string;
  image?: string | null;
  jsonLd?: object | object[];
  /** Resumen en HTML (nombre, foto, precio, links). Va dentro de #root: React lo reemplaza al pintar la página. */
  body?: string;
}

// El resumen no se ve (la app pinta lo mismo encima en cuanto carga), pero buscadores y lectores sin JavaScript sí lo leen.
const SEO_STYLE = "<style>#mc-seo{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}</style>";

/** Cambia título y metas del index.html por los de la página, y pone el resumen dentro de #root. */
export function renderPage(html: string, m: PageMeta): string {
  const url = SITE + m.path;
  const ld = m.jsonLd ? (Array.isArray(m.jsonLd) ? m.jsonLd : [m.jsonLd]) : [];
  const tags = [
    `<title>${e(m.title)}</title>`,
    `<meta name="description" content="${e(m.description)}">`,
    `<link rel="canonical" href="${e(url)}">`,
    `<meta property="og:title" content="${e(m.title)}">`,
    `<meta property="og:description" content="${e(m.description)}">`,
    `<meta property="og:url" content="${e(url)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="${BRAND}">`,
    `<meta property="og:locale" content="es_MX">`,
    m.image ? `<meta property="og:image" content="${e(m.image)}">` : "",
    m.image ? `<meta property="og:image:alt" content="${e(m.title)}">` : "",
    `<meta name="twitter:card" content="${m.image ? "summary_large_image" : "summary"}">`,
    ...ld.map((x) => `<script type="application/ld+json">${JSON.stringify(x).replace(/</g, "\\u003c")}</script>`),
    m.body ? SEO_STYLE : "",
  ].join("");
  let out = html
    .replace(/<title>[^<]*<\/title>/, "")
    .replace(/<meta (name="description"|property="og:[a-z_:]+"|name="twitter:[a-z]+")[^>]*>/g, "")
    .replace(/<link rel="canonical"[^>]*>/g, "")
    .replace(/<head>/, `<head>${tags}`);
  if (m.body) out = out.replace(/<div id="root">/, `<div id="root"><div id="mc-seo">${m.body}</div>`);
  return out;
}

const usd = (v: number) => `US$${v.toFixed(2)}`;
const mxn = (v: number) => `$${Math.round(v).toLocaleString("es-MX")} MXN`;

async function mxnRate(): Promise<number | null> {
  const { rows } = await pool.query("select rate from fx_rates where currency = 'MXN'");
  return rows[0] ? Number(rows[0].rate) : null;
}
/** "$1,234 MXN (US$68.50)" o solo dólares si no hay tipo de cambio. */
const priceText = (usdValue: number, rate: number | null) => (rate ? `${mxn(usdValue * rate)} (${usd(usdValue)})` : usd(usdValue));
/** La foto de 400 px de TCGplayer (la que enseña la ficha); otras fotos quedan igual. */
const bigImage = (url: string | null) => (url ? url.replace(/_200w\.jpg$/, "_400w.jpg") : null);
/** Nombre del juego para frases: "One Piece Card Game (Japón)" → "One Piece (Japón)". */
const shortGame = (name: string) => name.replace(/\b(Trading )?Card Game\b|\bTCG\b/gi, "").replace(/\s{2,}/g, " ").trim();

function breadcrumbs(items: { name: string; path?: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem", position: i + 1, name: it.name, ...(it.path ? { item: SITE + it.path } : {}),
    })),
  };
}
const crumbsHtml = (items: { name: string; path?: string }[]) =>
  `<nav aria-label="Migas">${items.map((it) => (it.path ? `<a href="${e(it.path)}">${e(it.name)}</a>` : e(it.name))).join(" › ")}</nav>`;

type Row = Record<string, any>;
const cardLink = (c: Row, rate: number | null) =>
  `<li><a href="${e(cardPath(c as { id: number; name: string; set_name: string }))}">${e(c.name)}${c.number ? ` ${e(c.number)}` : ""}</a>` +
  `${c.main_market != null ? ` · ${e(priceText(Number(c.main_market), rate))}` : ""}</li>`;

export async function cardMeta(id: number): Promise<PageMeta | null> {
  const { rows } = await pool.query(
    `select p.id, p.name, p.number, p.rarity, p.is_card, p.image_url, p.main_market, p.main_change_pct, p.set_id,
            s.name as set_name, g.display_name as game_name
     from products p join sets s on s.id = p.set_id join games g on g.id = p.game_id where p.id = $1`,
    [id],
  );
  const c = rows[0];
  if (!c) return null;
  const [rate, more] = await Promise.all([
    mxnRate(),
    pool.query(
      `select p.id, p.name, p.number, p.main_market, $2::text as set_name from products p
       where p.set_id = $1 and p.id <> $3 and p.main_market is not null order by p.main_market desc limit 12`,
      [c.set_id, c.set_name, c.id],
    ),
  ]);
  const market = c.main_market == null ? null : Number(c.main_market);
  const label = `${c.name}${c.number ? ` ${c.number}` : ""}`;
  const game = shortGame(c.game_name);
  const price = market == null ? null : priceText(market, rate);
  const pct = c.main_change_pct == null ? null : Number(c.main_change_pct);
  const change = pct == null ? "" : ` ${pct >= 0 ? "Subió" : "Bajó"} ${Math.abs(pct).toFixed(1)}% en la semana.`;
  const description = price
    ? `Precio de ${label} (${c.set_name}, ${game}): ${price}.${change} Historial semanal y valor de tu colección en ${BRAND}.`
    : `${label} de ${c.set_name} (${game}): precio e historial semanal en ${BRAND}.`;
  const path = cardPath(c);
  const image = bigImage(c.image_url);
  const alt = `${label} - ${c.set_name} (${game})`;
  const crumbs = [
    { name: BRAND, path: "/" },
    { name: `Precios de ${game}`, path: gamePath(c.game_name) },
    { name: c.set_name, path: setPath({ id: c.set_id, name: c.set_name }) },
    { name: label },
  ];
  const body = [
    crumbsHtml(crumbs),
    `<h1>Precio de ${e(label)}</h1>`,
    image ? `<img src="${e(image)}" alt="${e(alt)}" width="400" height="558">` : "",
    `<p>${e(c.set_name)} · ${e(c.game_name)}${c.rarity ? ` · ${e(c.rarity)}` : ""}</p>`,
    price ? `<p>Precio de mercado: ${e(price)}.${e(change)}</p>` : `<p>Aún sin precio de mercado.</p>`,
    more.rows.length ? `<h2>Más cartas de ${e(c.set_name)}</h2><ul>${more.rows.map((x) => cardLink(x, rate)).join("")}</ul>` : "",
  ].join("");
  return {
    title: `${label} · ${c.set_name} · precio | ${BRAND}`,
    description,
    path,
    image,
    body,
    jsonLd: [
      {
        "@context": "https://schema.org",
        "@type": "Product",
        name: label,
        url: SITE + path,
        description,
        category: `${c.game_name} · ${c.set_name}`,
        brand: { "@type": "Brand", name: c.game_name },
        ...(c.number ? { sku: String(c.number) } : {}),
        ...(image ? { image: [image] } : {}),
        ...(market != null
          ? { offers: { "@type": "AggregateOffer", priceCurrency: "USD", lowPrice: market.toFixed(2), highPrice: market.toFixed(2), offerCount: 1 } }
          : {}),
      },
      breadcrumbs(crumbs),
    ],
  };
}

export async function setMeta(id: number): Promise<PageMeta | null> {
  const { rows } = await pool.query(
    `select s.id, s.name, s.game_id, g.display_name as game_name, ss.value,
            (select count(*)::int from products p where p.set_id = s.id and p.is_card) as cards,
            (select p.image_url from products p where p.set_id = s.id and p.image_url is not null
              order by p.main_market desc nulls last limit 1) as image_url
     from sets s join games g on g.id = s.game_id left join set_stats ss on ss.set_id = s.id where s.id = $1`,
    [id],
  );
  const st = rows[0];
  if (!st) return null;
  const [rate, top] = await Promise.all([
    mxnRate(),
    pool.query(
      `select p.id, p.name, p.number, p.main_market, $2::text as set_name from products p
       where p.set_id = $1 and p.main_market is not null order by p.main_market desc limit 60`,
      [st.id, st.name],
    ),
  ]);
  const value = st.value == null ? null : Number(st.value);
  const game = shortGame(st.game_name);
  const worth = value == null ? "" : ` Valor del set completo: ${rate ? mxn(value * rate) : usd(value)}.`;
  const path = setPath(st);
  const crumbs = [{ name: BRAND, path: "/" }, { name: `Precios de ${game}`, path: gamePath(st.game_name) }, { name: st.name }];
  const description = `Precios de las ${st.cards} cartas de ${st.name} de ${game}.${worth} Ordena por precio, número o cambio semanal.`;
  return {
    title: `${st.name} (${game}) · precios de cartas | ${BRAND}`,
    description,
    path,
    image: bigImage(st.image_url),
    body: [
      crumbsHtml(crumbs),
      `<h1>Precios de ${e(st.name)} (${e(game)})</h1>`,
      `<p>${e(description)}</p>`,
      top.rows.length ? `<h2>Cartas más valiosas de ${e(st.name)}</h2><ul>${top.rows.map((x) => cardLink(x, rate)).join("")}</ul>` : "",
    ].join(""),
    jsonLd: [
      {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: `Precios de ${st.name}`,
        url: SITE + path,
        description,
        about: { "@type": "Thing", name: st.game_name },
      },
      breadcrumbs(crumbs),
    ],
  };
}

/** Juegos con productos, con su parte del link (/precios/<slug>). */
export async function gamesWithSlugs() {
  const { rows } = await pool.query(
    `select g.id, g.display_name as name from games g
     where g.enabled and exists (select 1 from products p where p.game_id = g.id)`,
  );
  return rows.map((g) => ({ id: Number(g.id), name: String(g.name), slug: gameSlug(String(g.name)) }));
}

/** Página "Precios de Pokémon" (/precios/pokemon): las cartas más caras y todos sus sets. */
export async function gameMeta(slug: string): Promise<PageMeta | null> {
  const g = (await gamesWithSlugs()).find((x) => x.slug === slug);
  if (!g) return null;
  const [rate, top, sets, count] = await Promise.all([
    mxnRate(),
    pool.query(
      `select p.id, p.name, p.number, p.main_market, p.image_url, s.name as set_name from products p join sets s on s.id = p.set_id
       where p.game_id = $1 and p.is_card and p.main_market is not null order by p.main_market desc limit 50`,
      [g.id],
    ),
    pool.query("select id, name from sets where game_id = $1 order by published_on desc nulls last, name", [g.id]),
    pool.query("select count(*)::int as n from products where game_id = $1 and is_card", [g.id]),
  ]);
  const game = shortGame(g.name);
  const cards = Number(count.rows[0]?.n ?? 0);
  const path = gamePath(g.name);
  const crumbs = [{ name: BRAND, path: "/" }, { name: `Precios de ${game}` }];
  const description =
    `Precios de cartas de ${game} en pesos mexicanos y dólares: ${cards.toLocaleString("es-MX")} cartas de ${sets.rows.length} sets, ` +
    `actualizados cada semana. Busca tu carta, ve su historial y lleva el valor de tu colección en ${BRAND}.`;
  const image = bigImage(top.rows.find((r) => r.image_url)?.image_url ?? null);
  return {
    title: `Precios de cartas ${game} en México (MXN) | ${BRAND}`,
    description,
    path,
    image,
    body: [
      crumbsHtml(crumbs),
      `<h1>Precios de cartas ${e(game)}</h1>`,
      `<p>${e(description)}</p>`,
      top.rows.length ? `<h2>Cartas de ${e(game)} más caras</h2><ul>${top.rows.map((x) => cardLink(x, rate)).join("")}</ul>` : "",
      sets.rows.length
        ? `<h2>Sets de ${e(game)}</h2><ul>${sets.rows.map((s) => `<li><a href="${e(setPath(s))}">${e(s.name)}</a></li>`).join("")}</ul>`
        : "",
    ].join(""),
    jsonLd: [
      {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: `Precios de cartas ${game}`,
        url: SITE + path,
        description,
        about: { "@type": "Thing", name: g.name },
        ...(top.rows.length
          ? {
              mainEntity: {
                "@type": "ItemList",
                itemListElement: top.rows.slice(0, 20).map((x, i) => ({ "@type": "ListItem", position: i + 1, url: SITE + cardPath(x as { id: number; name: string; set_name: string }), name: x.name })),
              },
            }
          : {}),
      },
      breadcrumbs(crumbs),
    ],
  };
}

// ---- Mapa del sitio: un índice que apunta a páginas fijas + juegos, sets, y cartas en archivos de 10,000 ----

const xml = (body: string, root: "urlset" | "sitemapindex") =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<${root} xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"` +
  `${root === "urlset" ? ' xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"' : ""}>\n${body}\n</${root}>\n`;
const url = (path: string, image?: string | null) =>
  `<url><loc>${e(SITE + path)}</loc>${image ? `<image:image><image:loc>${e(image)}</image:loc></image:image>` : ""}</url>`;

/** Productos con precio (cartas y sellado): los que vale la pena que Google conozca. */
const CARDS_WHERE = "p.main_market is not null";

export async function sitemapIndex(): Promise<string> {
  const { rows } = await pool.query(`select count(*)::int as n from products p where ${CARDS_WHERE}`);
  const pages = Math.max(1, Math.ceil(Number(rows[0]?.n ?? 0) / SITEMAP_PAGE));
  const files = ["sitemap-paginas.xml", "sitemap-sets.xml", ...Array.from({ length: pages }, (_, i) => `sitemap-cartas-${i + 1}.xml`)];
  return xml(files.map((f) => `<sitemap><loc>${SITE}/${f}</loc></sitemap>`).join("\n"), "sitemapindex");
}

/** Un archivo del mapa: "paginas", "sets" o "cartas-N". null si no existe. */
export async function sitemapPart(part: string): Promise<string | null> {
  if (part === "paginas") {
    const games = await gamesWithSlugs();
    return xml(["/", "/buscar", "/explorar", "/planes", ...games.map((g) => gamePath(g.name))].map((p) => url(p)).join("\n"), "urlset");
  }
  if (part === "sets") {
    const { rows } = await pool.query("select id, name from sets order by published_on desc nulls last, id");
    return xml(rows.map((s) => url(setPath(s))).join("\n"), "urlset");
  }
  const m = /^cartas-(\d{1,4})$/.exec(part);
  if (!m || Number(m[1]) < 1) return null;
  const { rows } = await pool.query(
    `select p.id, p.name, p.image_url, s.name as set_name
     from products p join sets s on s.id = p.set_id
     where ${CARDS_WHERE} order by p.id limit $1 offset $2`,
    [SITEMAP_PAGE, (Number(m[1]) - 1) * SITEMAP_PAGE],
  );
  if (!rows.length && Number(m[1]) > 1) return null;
  return xml(
    rows.map((c) => url(cardPath(c), bigImage(c.image_url))).join("\n"),
    "urlset",
  );
}
