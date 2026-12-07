# Publicar en Cloudflare (gratis)

Desde dic 2026 el sitio va en **Cloudflare Workers**: la web (archivos estáticos) y la API en un solo Worker.
La base sigue en **Neon**. GitHub solo guarda el código y corre las pruebas de cada PR; la publicación la hace
Cloudflare con sus propios minutos (Workers Builds: 3,000 min/mes gratis, aunque el repo sea privado).

## Qué hay en el repo

| Archivo | Qué hace |
| --- | --- |
| `wrangler.jsonc` | Configuración del Worker: carpeta de la web, rutas que van a la API, cron diario de avisos. |
| `scripts/cloudflare-build.mjs` | Aplica migraciones nuevas (si hay `DATABASE_URL`) y arma la web en `.cloudflare/public` con sus cabeceras (`_headers`). |
| `scripts/web-static.mjs` | La parte de la web que comparten Cloudflare y Vercel (título, arranque rápido, CSP, robots, version.json). |
| `apps/api/src/worker.ts` | Entrada del Worker: pasa `/api/*`, `/card/*`, `/set/*`, `/precios/*` y los sitemaps a la API. |
| `apps/api/src/mini-fastify.ts` | Fastify no corre en Workers (genera código con `new Function`); esta versión chica hace lo mismo para lo que usa `app.ts`. `npm run test:worker -w api` corre todas las pruebas con ella. |

En Node (servidor local, pruebas, sync) todo sigue igual, con Fastify de verdad.

## Darlo de alta (una sola vez, lo hace Ogar)

1. Crear la cuenta gratis en <https://dash.cloudflare.com/sign-up> (no pide tarjeta).
2. **Workers & Pages › Create › Import a repository** › conectar GitHub › elegir `Master1101/micolector`.
   Cloudflare pide instalar su app de GitHub: darle acceso solo a este repo.
3. En la configuración del proyecto:
   - **Project name:** `micolector` (tiene que ser igual al `name` de `wrangler.jsonc`).
   - **Build command:** `npm run cloudflare-build`
   - **Deploy command:** `npx wrangler deploy`
   - **Production branch:** `main`
4. **Variables de compilación** (Settings › Build › Variables and secrets): `DATABASE_URL` = la cadena **directa** de
   Neon (la misma del secreto de GitHub). Con ella el build aplica las migraciones antes de publicar.
5. **Variables y secretos del Worker** (Settings › Variables and secrets), los mismos que hoy tiene Vercel:
   `DATABASE_URL` (la de Neon con *pooler*), `CORS_ORIGIN`, `CRON_SECRET`, `EBAY_INGEST_TOKEN`, `PRO_ABIERTO`,
   `RATE_LIMITS`, `ADMIN_EMAIL`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `RESEND_API_KEY`, `EMAIL_FROM`,
   `SUPPORT_TO`, `PUBLIC_SITE_URL`, `SITE_URL`. Los que no existan en Vercel se dejan sin poner.
6. Publicar. Queda en `https://micolector.<tu-subdominio>.workers.dev`. Revisar ahí que abra, busque y entre a la cuenta.

### Hyperdrive (recomendado, gratis)

Cada visita abre conexiones nuevas a Neon. Hyperdrive las deja abiertas y cerca de la base, así cada página responde
más rápido. **Storage & Databases › Hyperdrive › Create** con la cadena de Neon (sin *pooler*), copiar su id y en
`wrangler.jsonc` quitar las `//` de la línea `"hyperdrive"` y pegar el id. Con Hyperdrive el Worker ya no usa el
`DATABASE_URL` de sus variables.

**Importante:** en Hyperdrive › Settings › **Caching** debe estar **Disabled**. Con la caché prendida, lo que
se acaba de guardar (portafolio, alertas, cuenta) tarda hasta 75 s en verse. Ver docs/servidor.md.

## Límites del plan gratis

- 100,000 visitas a la API por día (la web estática no cuenta). Hyperdrive: 100,000 consultas por día.
- **10 ms de CPU por visita.** Esperar a la base no cuenta. Las rutas normales gastan pocos ms; las pesadas (sitemaps
  de cartas, escáner) pueden pasarse: Cloudflare responde error 1102 en esa visita. Si pasa seguido, el plan
  Workers Paid (US$5/mes) sube el límite a 30 s.
- El cron de avisos (9:00 a.m. CDMX) también tiene 10 ms de CPU.

## Lo que ya no hace GitHub

- **Publicar:** lo hace Cloudflare en cada merge a `main`. `publicar.yml` quedó solo a mano (para volver a Vercel).
- **Actualizar precios** (sync semanal, Apify, eBay, conteo, rellenar historial): apagados en GitHub; se corren desde
  la PC (`npm run sync -w api` con `DATABASE_URL`) o, más adelante, desde un VPS.
- **Respaldo de cuentas antes de publicar:** ya no corre en cada publicación. Neon guarda historial para restaurar la
  base a un momento anterior; para un respaldo a mano: `npm run respaldo -w api -- respaldo.json`.

## Volver a Vercel

Vercel sigue configurado. Correr a mano **Actions › Publicar en Vercel** o, en Vercel, *Create Deployment* de `main`.
