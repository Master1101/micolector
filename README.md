# MiColector

App de precios de cartas TCG (web, Android e iOS).

**Beta 1:** qué está listo y qué falta, paso a paso, en [docs/beta1.md](docs/beta1.md).

Todas las búsquedas de los usuarios consultan **solo nuestra base de datos**. Esa base se llena una vez por semana desde [TCGCSV](https://tcgcsv.com), que publica los precios de TCGplayer para todos los juegos (Pokémon, Magic, One Piece, Yu-Gi-Oh!, Lorcana y más).

## Estructura

```
apps/
  api/   Backend en Node + Fastify + Postgres
         ├─ db/migrations/   Esquema SQL (se aplica solo al arrancar o sincronizar)
         ├─ src/sync/        Sincronización semanal desde TCGCSV
         └─ src/app.ts       Endpoints: /search, /cards/:id, /games, /sync/status
  app/   App Expo (expo-router): web + Android + iOS
         ├─ src/app/index.tsx       Búsqueda
         └─ src/app/card/[id].tsx   Ficha de carta
.github/workflows/
  sync-semanal.yml   Corre la sincronización cada lunes
  ci.yml             Pruebas en cada PR
```

## Correr en local

Requisitos: Node 22 y Postgres 16.

```bash
npm install
createdb micolector                          # o usa el DATABASE_URL que quieras (ver apps/api/.env.example)
npm run sync -- --games 3,68 --max-sets 10   # carga rápida de prueba (Pokémon y One Piece)
npm run api                                  # API en http://localhost:3001
npm run web                                  # app web (pulsa "w"); usa EXPO_PUBLIC_API_URL
```

Sincronización completa (20 juegos, ~400 mil productos): `npm run sync`. Tarda alrededor de 1 a 2 minutos y ocupa ~385 MB en Postgres; el historial crece ~60 MB por semana.

Opciones de `npm run sync --`:

| Opción | Qué hace |
| --- | --- |
| `--games 3,68` | Solo esos juegos (categoryId de TCGplayer) |
| `--max-sets 5` | Máximo de sets por juego, para pruebas |
| `--full` | Vuelve a bajar los productos aunque el set no haya cambiado |

Historial de semanas pasadas: `npm run backfill -- --weeks 8` lo llena con el archivo diario de TCGCSV (en GitHub: workflow *Rellenar historial de precios*). El historial solo guarda precios de US$1 o más.

Los juegos que se sincronizan por defecto están en `games.enabled` (ver `db/migrations/002_default_games.sql`).

## Cómo funciona la sincronización

1. Baja la lista de sets de cada juego habilitado.
2. Si el set cambió desde la última vez (`modifiedOn`), baja sus productos (cartas y sellado).
3. Siempre baja los precios del set y actualiza `prices_current`.
4. Guarda un punto por semana (lunes) en `price_history` para las gráficas y el portafolio.
5. Registra la corrida en `sync_runs` (consulta `GET /sync/status`).

Si un set falla, la corrida sigue y queda como `partial`; la próxima vuelve a intentarlo.

## Base de datos

| Tabla | Contenido |
| --- | --- |
| `games` | Juegos (id = categoryId de TCGplayer) y si se sincronizan |
| `sets` | Expansiones (id = groupId) |
| `products` | Cartas y producto sellado (id = productId), con número, rareza, imagen y su precio principal copiado para filtrar y ordenar rápido |
| `prices_current` | Último precio por variante (Normal, Holofoil, Foil…) y fuente, con el precio de la semana anterior y su cambio en % |
| `price_history` | Un precio por semana por variante |
| `sync_runs` | Bitácora de sincronizaciones |

La columna `source` en los precios deja lugar para eBay (promedio de las últimas 3 ventas) más adelante.

## Producción

- **Vercel** sirve la web y la API en el mismo dominio (`/api/*`). `npm run vercel-build` arma `.vercel/output` con la [Build Output API](https://vercel.com/docs/build-output-api): la web estática y la API empaquetada como una sola función. En Vercel van las variables `DATABASE_URL` (conexión *pooled* de Neon) y `PG_POOL_MAX=3`.
- **Neon** (Postgres). Cabe en el plan gratis (0.5 GB) al inicio; el historial semanal lo va llenando, así que en unas semanas hay que pasar al plan de pago por uso.
- **GitHub Actions** corre `sync-semanal.yml` con el secreto `DATABASE_URL` (conexión directa de Neon).

## Prueba e2e (navegador)

`e2e/flujos.test.mjs` recorre la web como un usuario: crear cuenta, buscar, agregar, alerta, CSV, portafolios, salir/entrar y "olvidé mi contraseña". Corre en CI (job `e2e`). En local:

```bash
EXPO_PUBLIC_API_URL=/api npm run build:web -w app
npx tsx e2e/seed.mts                       # datos de prueba
npm run api &                              # API en :3001
node e2e/serve.mjs 8081 &                  # web + /api como en Vercel
npm run e2e                                # CHROMIUM_PATH=... para usar un Chromium ya instalado
```

## Errores

La API guarda los errores 500 y los de la web (pantallas que truenan) en `app_errors`, agrupados y sin datos personales (`src/errors.ts`). Salen en el resumen semanal y, con `ADMIN_EMAIL` en Vercel, en un correo diario.
