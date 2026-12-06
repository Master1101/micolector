# Velocidad del sitio

Cómo carga la web y qué la hace rápida (PR "Sitio más rápido", 5 dic 2026). Si cambias algo de esto, mide antes y después.

## Arranque (index.html, `scripts/vercel-build.mjs`)

La web es una app de Expo: sin JavaScript no hay pantalla. Antes el navegador bajaba ~1.5 MB de JS (≈330 KB comprimido),
lo corría y hasta entonces pedía el código de la pantalla y luego sus datos, uno tras otro. Ahora el HTML:

- Pinta el fondo del tema del usuario y una carta brillante (solo CSS) desde el primer instante.
- Pide en paralelo con el JS: el código base (`_layout`), el de la pantalla abierta y la fuente.
- Pide los datos de la primera pantalla (`/api/explore`, `/api/cards/:id`, `/api/sets/:id`, `/api/games`, `/api/fx`,
  `/api/geo`) y los deja en `window.__mcPre`; `request()` en `lib/api.ts` usa esa respuesta la primera vez.
  Si una pantalla cambia la URL de su primera consulta, actualiza el script `boot` del build.

## API

- `api_cache` (migración 020) + `src/cache.ts`: `/games`, `/explore`, `/games/:id/sets` y `/filters` se calculan una vez
  y se guardan (memoria 5 min + tabla 12 h). `refreshMainPrices()` y `refreshExploreStats()` la vacían.
- El CDN de Vercel guarda las consultas públicas (10 min; Explorar 1 h) y las sirve viejas mientras refresca. Cada
  despliegue empieza con el CDN vacío: por eso importa la caché de la tabla.
- La función corre en `cle1` (Cleveland = AWS us-east-2, donde está Neon).

## Imágenes y fuente

- expo-image ya carga diferido (`loading="lazy"`) en la web; la foto grande de la ficha va con prioridad alta.
- Space Grotesk 700 recortada a letras latinas (`apps/app/assets/fonts`, 84 → 41 KB).

## Medir

Celular simulado (Chrome, 4G lento: 150 ms, 1.6 Mbps, CPU 4x), con Playwright sin `page.route` (desactiva la caché HTTP).
