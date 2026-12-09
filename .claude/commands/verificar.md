---
description: Corre typecheck, lint, i18n y pruebas antes de dar un cambio por terminado
---

Verifica el estado del repo:

1. `npm run typecheck -w api` y `npm run typecheck -w app`
2. `npm run lint -w app`
3. `npm run i18n`
4. `npm test`

Resume qué pasó y qué falló, con el error exacto de cada falla.
