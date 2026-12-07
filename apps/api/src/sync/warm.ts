// Deja armadas en api_cache las respuestas pesadas (juegos, Explorar, sets, filtros, mapas del sitio, "Precios de
// <juego>") justo después de cambiar precios. Así ninguna visita tiene que calcularlas: en Cloudflare Workers cada
// visita tiene 10 ms de CPU y armar algunas tarda más. Corre al final del sync (Node, sin ese límite).
import { buildApp } from "../app.js";
import { pool } from "../db.js";
import { gamesWithSlugs, SITEMAP_PAGE } from "../seo.js";

export async function warmCache(): Promise<number> {
  const app = await buildApp({ logger: false });
  try {
    const games = await gamesWithSlugs();
    const { rows } = await pool.query<{ n: number }>("select count(*)::int as n from products where is_card");
    const parts = Math.max(1, Math.ceil((rows[0]?.n ?? 0) / SITEMAP_PAGE));
    const urls = [
      "/games", "/explore", "/sitemap.xml", "/sitemap-paginas.xml", "/sitemap-sets.xml",
      ...games.flatMap((g) => [`/explore?game=${g.id}`, `/games/${g.id}/sets`, `/filters?game=${g.id}`, `/seo/precios/${g.slug}`]),
      ...Array.from({ length: parts }, (_, i) => `/sitemap-cartas-${i + 1}.xml`),
    ];
    let ok = 0;
    for (const url of urls) if ((await app.inject({ url })).statusCode < 400) ok++;
    return ok;
  } finally {
    await app.close();
  }
}
