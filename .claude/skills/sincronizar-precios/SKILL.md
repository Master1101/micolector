---
name: sincronizar-precios
description: Cómo correr y depurar la sincronización de precios desde TCGCSV en local. Úsala cuando haya que cargar datos, probar el sync o investigar una corrida fallida.
---

# Sincronizar precios

1. Asegúrate de tener Postgres corriendo y `DATABASE_URL` configurado (ver `apps/api/.env.example`).
2. Para una prueba rápida: `npm run sync -- --games 3,68 --max-sets 10`.
3. Sincronización completa: `npm run sync` (1 a 2 minutos, ~385 MB).
4. `--full` vuelve a bajar productos aunque el set no haya cambiado.
5. Revisa el resultado con `GET /sync/status` o la tabla `sync_runs`. Una corrida `partial` significa que algún set falló; la siguiente lo reintenta.

Los juegos habilitados por defecto están en `apps/api/db/migrations/002_default_games.sql`.
