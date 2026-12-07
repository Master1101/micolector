# Servidor de la base (Oracle Cloud, gratis)

Desde el 7 dic 2026 la base de MiColector vive en un servidor **Always Free** de Oracle Cloud
(Querétaro, ARM 2 núcleos, 12 GB RAM, 100 GB disco, Ubuntu 24.04) con **Postgres 18**. Neon queda solo como respaldo viejo.

## Cómo se conecta la web
- El servidor **no abre el puerto 5432** a internet. Cloudflare llega por un túnel:
  `cloudflared` (servicio en el servidor) → túnel **micolector** → Workers VPC **micolector-db** (127.0.0.1:5432)
  → Hyperdrive **micolector-oracle** → binding `HYPERDRIVE` del Worker (`wrangler.jsonc`).
- `apps/api/src/worker.ts` usa `env.HYPERDRIVE.connectionString` como `DATABASE_URL`.
- **Caché de Hyperdrive: APAGADA** (Hyperdrive › micolector-oracle › Settings › Caching: Disabled, 7 dic 2026).
  Con la caché prendida (60 s) las lecturas salían viejas después de escribir: agregabas una carta al portafolio y no
  aparecía, igual con alertas, cuenta y sesiones. No volver a prenderla: lo público ya se guarda en `api_cache` y en el
  CDN (cache-control).
- La compilación de Cloudflare **no** puede llegar a la base (es privada): las migraciones nuevas se aplican en el servidor.

## Entrar al servidor
Solo desde **Cloud Shell** de Oracle (consola de Oracle › icono de terminal › Cloud Shell): `ssh mc`.
- Credenciales de la base: `~/db.env` (solo en el servidor).
- Respaldo diario: `/var/backups/micolector/micolector-<día>.dump` (7 días, 3:30 a.m. CDMX).

## Copiar de Neon otra vez (si hiciera falta)
`~/neon.url` + `~/copiar-neon.sh` (pg_dump de Neon → pg_restore local). Neon puede tardar >10 s en despertar.

## API en el servidor (escáner)

El plan gratis de Workers da 10 ms de CPU por visita. El escáner (`POST /api/scan/match`) arma un índice de
~130 mil nombres en memoria y no cabe: Cloudflare respondía 503. Ahora esas rutas (`HEAVY_ROUTES` en
`apps/api/src/worker.ts`: `/scan/match`, `/portfolio/match` y los `sitemap-cartas-N.xml`) se atienden en el servidor Oracle:

- Servicio systemd `micolector-api` (`servidor/micolector-api.service`): la misma API con Node y Fastify, solo en
  `127.0.0.1:4849`, con la base local. `TRUST_PROXY_IP=1` toma la IP del visitante de `x-real-ip` (la pone el Worker).
- Workers VPC service `micolector-api` (HTTP 4849, túnel `micolector`, id `01a2506c-512f-7a81-a9f7-7c256109bd62`),
  ligado al Worker como `VPS` en `wrangler.jsonc`.
- `servidor/actualizar-precios.sh` (cron de los lunes) reinicia el servicio al final para que tome el código nuevo.
  Tras un merge que cambie el escáner: `ssh mc 'cd micolector && git pull -q && sudo systemctl restart micolector-api'`.

Instalar (una vez): `sudo cp ~/micolector/servidor/micolector-api.service /etc/systemd/system/ && sudo systemctl daemon-reload && sudo systemctl enable --now micolector-api`.
Probar: `curl -s localhost:4849/health`.

## Trabajos de precios del servidor

`~/actualizar-precios.sh` es una copia de `servidor/correr.sh`: baja `main` y corre `servidor/actualizar-precios.sh`
del repo (así los cambios llegan con cada merge). Cron del servidor (`crontab -l`):

| Cuándo (UTC) | Modo | Qué hace |
| :--- | :--- | :--- |
| Lunes 10:00 (4 a.m. CDMX) | `semanal` | TCGCSV, listas oficiales japonesas, portadas JP, `diario`, resumen |
| Diario 15:00 (9 a.m. CDMX) | `diario` | `npm run diario -w api`: revisa lo que subió la extensión, rearma Explorar y su caché, tipos de cambio, avisos de alertas |

El Worker ya no tiene cron (`wrangler.jsonc`): sus avisos se pasaban de los 10 ms de CPU.

## Quién pone cada precio (7 dic 2026)

| Precio | Fuente | Quién lo trae |
| :--- | :--- | :--- |
| Suelta inglesa (y Pokémon Japón) | TCGplayer (ventas, o listado con ⚠) | Servidor, lunes (TCGCSV) |
| Suelta japonesa One Piece / Fusion World / Gundam | PriceCharting (páginas de set) | Extensión, cada 6 días por set |
| Suelta japonesa Digimon / Union Arena | eBay (mediana de 3 ventas) | Extensión |
| PSA 10 / PSA 9 (todas) | PriceCharting carta por carta; eBay si lo corres | Extensión |
| Últimas ventas (ficha) | eBay + PriceCharting juntas | Extensión |

- Un solo precio por variante: el de la corrida más reciente (eBay o PriceCharting) borra el de la otra fuente **solo de esta
  semana**; las semanas pasadas quedan en la gráfica.
- PriceCharting no relee por popularidad las PSA que eBay ya trajo en los últimos 60 días (y eBay no relee lo que
  PriceCharting guardó: esa página deja los dos grados como buscados).
- El servidor **no** puede leer PriceCharting ni eBay por su cuenta: PriceCharting le responde 403 con verificación de
  Cloudflare (probado 7 dic desde el servidor) y eBay pide sesión. No se evade: eso se queda en la extensión de la PC.
