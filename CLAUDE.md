# micolector

Precios de cartas coleccionables (TCG). Monorepo con npm workspaces (`apps/*`). Requisitos: Node 22 y Postgres 16.

## Estructura

- `apps/api/` Backend Node + Fastify + Postgres (TypeScript con `tsx`).
  - `db/migrations/` esquema SQL; se aplica al arrancar o sincronizar.
  - `src/sync/` sincronización semanal desde TCGCSV, más eBay, Japón, backfill y estadísticas.
  - `src/app.ts` endpoints (`/search`, `/cards/:id`, `/games`, `/sync/status`).
- `apps/app/` App Expo (expo-router) para web, Android e iOS.
- `e2e/` pruebas de flujos de punta a punta.
- `scripts/` build de Cloudflare, revisión de i18n, encabezados de seguridad.
- `servidor/` scripts y servicio systemd del servidor.
- `tools/ebay-extension/` extensión de navegador para eBay.
- `docs/` notas por tema (seguridad, SEO, idiomas y monedas, servidor, etc.). Léelas antes de tocar ese tema.
- `.github/workflows/` CI y tareas programadas (sync semanal, backfill, eBay).

## Comandos

```bash
npm install
npm run api          # API en http://localhost:3001
npm run web          # app web
npm run sync -- --games 3,68 --max-sets 10   # carga rápida de prueba
npm test             # pruebas de la API
npm run e2e          # pruebas e2e
npm run i18n         # revisa traducciones
npm run typecheck -w api
npm run typecheck -w app
npm run lint -w app
```

## Convenciones

- El código, los comentarios, los docs y los commits están en español.
- Un cambio de esquema va en una migración nueva en `apps/api/db/migrations/`; nunca edites una migración existente.
- Todo texto visible al usuario pasa por i18n; corre `npm run i18n` después de cambiarlo.
- Antes de dar algo por terminado: typecheck y pruebas del workspace que tocaste.

## Áreas de la empresa

`areas/` tiene una carpeta por área (dirección, producto, ingeniería, diseño, marketing, ventas, operaciones, atención al cliente, finanzas, legal, recursos humanos, datos). Cada una tiene su `README.md` y su propio `CLAUDE.md` con el contexto de esa área. Ver `areas/README.md`.

## OpenSpec

Los cambios grandes se planean con OpenSpec antes de programarlos. Las specs viven en `openspec/specs/` y los cambios en curso en `openspec/changes/`; la configuración está en `openspec/config.yaml` (artefactos en español). Flujo: `/openspec-propose "idea"` → `/openspec-apply-change` → `/openspec-archive-change`.
