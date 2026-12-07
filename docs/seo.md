# SEO: que Google encuentre cartas, sets y juegos

La web es una app de una sola página (Expo). Para que Google, Bing y las vistas previas de WhatsApp/Facebook
vean algo distinto en cada página, la API arma el HTML inicial de cada carta, set y juego
(`apps/api/src/seo.ts`) y Vercel le manda esas rutas (`scripts/vercel-build.mjs`).

## Qué hay

- **Links con nombre**: `/card/123-charizard-ex-obsidian-flames` (nombre + set), `/set/45-obsidian-flames`,
  `/precios/pokemon`. Lo que vale es el número; la app y la API leen solo ese (`idOf`). Los links viejos
  (`/card/123`) o con otro texto mandan con **301** al correcto, así no se pierde nada de lo ya compartido.
  La app arma los links con `cardPath` / `setPath` / `gamePath` (`apps/app/src/lib/slug.ts`); la API tiene
  una copia igual (`apps/api/src/slug.ts`) y `test/seo.test.ts` revisa que den lo mismo.
- **Precios por juego**: `/precios/<juego>` ("Precios de cartas Pokémon en México (MXN)"), abre el buscador
  en las cartas de ese juego, de la más cara a la más barata. Las migas de carta y set llevan aquí.
  El link del juego sale de su nombre sin "Card Game"/"TCG": `one-piece-japon`, `dragon-ball-super-fusion-world`,
  `magic-the-gathering`, `yu-gi-oh`…
- **Cada página trae en su HTML**: título y descripción propios, link canónico, foto (`og:image`, la de 400 px),
  datos estructurados (Product + BreadcrumbList en cartas; CollectionPage en sets y juegos) y un resumen en
  texto dentro de `#root` (h1, foto con texto alternativo, precio en pesos y dólares, links al juego, al set y a
  otras cartas). El resumen no se ve: React lo reemplaza con la página real (que dice lo mismo) en cuanto carga.
- **Mapa del sitio**: `/sitemap.xml` es un índice → `sitemap-paginas.xml` (inicio, buscar, explorar, planes y
  cada juego), `sitemap-sets.xml` y `sitemap-cartas-N.xml` (10,000 por archivo, todas las que tienen precio,
  cada una con su foto para Google Imágenes).
- **robots.txt** (lo escribe el build): deja leer la API, porque Google la necesita para pintar las páginas
  (antes estaba bloqueada y Google veía las fichas vacías). El JSON de la API lleva `X-Robots-Tag: noindex`
  para que no salga en búsquedas. Se bloquean cuenta, portafolio, lote y contraseñas.
- El título de la pestaña de una carta incluye "precio" (Google usa el título ya pintado).

Todo se guarda en el CDN de Vercel un día (`s-maxage=86400`), así que no pega en la base.

## Lo que falta que haga Ogar (gratis)

1. **Google Search Console** (https://search.google.com/search-console): "Agregar propiedad" → **Prefijo de URL**
   → `https://micolector.vercel.app` → verificación por **Etiqueta HTML**. Copia solo el código de
   `content="…"`, ponlo en Vercel como variable `GOOGLE_SITE_VERIFICATION` y vuelve a publicar
   ("Publicar en Vercel"). Luego "Verificar".
2. En Search Console → **Sitemaps** → escribe `sitemap.xml` → Enviar.
3. Opcional: **Bing Webmaster Tools** (https://www.bing.com/webmasters) → "Importar desde Google Search Console".

Google tarda de días a semanas en indexar; Search Console enseña cuántas páginas ya entraron y con qué búsquedas
aparece el sitio.

## Cuando haya dominio propio

1. Agregar el dominio en Vercel (Settings → Domains) y poner `micolector.vercel.app` como **redirect 301** al dominio.
2. Variable `PUBLIC_SITE_URL=https://tudominio.com` en Vercel (canónicos, mapa del sitio y robots.txt la usan).
3. En Search Console agregar la propiedad del dominio nuevo y usar "Cambio de dirección".
