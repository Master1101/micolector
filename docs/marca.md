# Cambiar el nombre de la marca

El nombre vive en dos constantes:

- `apps/app/src/lib/brand.ts`: `name`, las dos partes del logo (`logo`), el lema y el correo público.
- `apps/api/src/brand.ts`: el mismo nombre para correos, SEO y avisos de errores.

Archivos que no pueden importar código y también llevan el nombre:

- `apps/app/app.json` (`name`, `slug` solo si se publica una app nueva en las tiendas)
- `apps/app/public/manifest.webmanifest` (`name`, `short_name`)
- `apps/app/public/sw.js` (si lo menciona)
- `EMAIL_FROM` en Vercel (`NuevaMarca <avisos@dominio>`)

El aviso de privacidad y los términos toman el nombre de `brand.ts`, así que se actualizan solos.
Cambia su fecha ("updated") en `privacidad.tsx` y `terminos.tsx`, porque cambia la identidad del responsable.
