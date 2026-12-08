# Kayou (cartas en inglés)

- Fuente: sitio oficial `www.kayouofficial.com/en-US` (Next.js; los datos vienen dentro de la página). `apps/api/src/sync/kayou.ts`.
- Cada licencia es un juego (ids 1101-1107, `KAYOU_GAMES` en `ebay.ts`): Naruto, My Little Pony, Demon Slayer, KPop Demon Hunters, tokidoki, Winx Club, Monster Jam. Cada serie es un set (ids desde 1.45e9, con portada = foto de la caja) y cada carta trae nombre, rareza, código impreso (`NRSA01-SSR-021L3`) y foto (webp, ~130 KB).
- Solo sets en inglés/globales (lo pidió Ogar); las chinas no. Sin mercancía (marcos, álbumes...).
- Se corre con `npm run jp -w api -- --only kayou` (también entra en `npm run jp`). Lento (2 s por página) y se detiene si el sitio bloquea.
- Precios: no vienen del sitio. Solo eBay (extensión): búsqueda `Kayou <nombre> <rareza> <número>` y la venta debe decir Kayou y traer rareza y número (`kayouParts`/`keepSale` en `ebay.ts`). Con precio de eBay la carta lo usa como precio principal (como los juegos japoneses).
- Algunas series (My Little Pony "Discord!!!") no traen nombres: la carta se llama como su código.
