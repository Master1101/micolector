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

Además, `scripts/vercel-build.mjs` escribe el título y `apple-mobile-web-app-title` del HTML base,
y los íconos (`apps/app/public/icons/*`, `apps/app/assets/images/*`) llevan las iniciales de la marca.

## Rebrand a TCG Hits (7 dic 2026)

Se cambió de MiColector a **TCG Hits** (logo "TCG" + "Hits" con brillo, íconos con "TH").
A propósito se quedó igual, para no romper nada:

- Las claves de `localStorage` (`micolector.theme`, `micolector.lang`, la sesión...): cambiarlas cerraría la sesión
  y borraría tema, idioma y moneda guardados de todos.
- `micolector.vercel.app`, el nombre del proyecto en Vercel y el repo: se cambian cuando llegue el dominio nuevo
  (agregarlo en Vercel › Settings › Domains y poner `PUBLIC_SITE_URL` y `SITE_URL` con el dominio; ver docs/beta1.md).
  Al cambiar de dominio, agrega el nuevo a `allowedOrigin` en `apps/api/src/security.ts`, a la extensión de eBay
  (`host_permissions`) y a `robots.txt`.
- `slug`, `scheme` y `bundleIdentifier`/`package` de `app.json`: la app aún no está en tiendas; se eligen al publicarla.
- La base de datos local de prueba (`micolector`) y la carpeta `%USERPROFILE%\.micolector` del admin y de eBay.
