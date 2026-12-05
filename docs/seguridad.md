# Seguridad del sitio

Revisión del 5 de diciembre de 2026. Qué protege el sitio, qué se cambió y qué falta que haga Ogar.

## Lo que ya estaba bien

- Contraseñas con scrypt; sesiones con token aleatorio guardado solo como hash; cierre de sesiones al cambiar o restablecer contraseña.
- Todas las consultas a Postgres van con parámetros (sin inyección SQL). Las rutas del portafolio y alertas siempre filtran por el usuario de la sesión.
- El plan (gratis / pro) solo se cambia desde la base, nunca desde la API.
- No hay llaves ni contraseñas en el repo ni en su historial.
- Token de ingesta (extensión) comparado en tiempo constante; links de restablecer contraseña de un solo uso y 24 h.

## Lo que se agregó

| Qué | Dónde |
| --- | --- |
| Límites de intentos (tabla `rate_limits`, con hash, sin guardar IP ni correo): login 10 fallos por correo y 50 intentos por IP cada 15 min; registro 20/h por IP; olvidé contraseña 10/h; restablecer 20/h; Ayuda 10/h; escáner 120 cada 10 min; cambiar o borrar cuenta 10 cada 15 min; token de la extensión 20 fallos/h por IP | `apps/api/src/security.ts`, `app.ts` |
| Login tarda lo mismo exista o no el correo (no revela quién tiene cuenta) | `auth.ts` |
| CORS solo para nuestro dominio, eBay y PriceCharting (la extensión) y localhost. `CORS_ORIGIN` agrega más | `security.ts` |
| Cabeceras en todo el sitio: CSP (solo scripts propios), HSTS, no se puede meter en iframes, cámara solo para este sitio | `scripts/security-headers.mjs` |
| El motor del escáner (onnxruntime-web) se sirve desde `/vendor/ort/` y no desde jsDelivr: ningún código de otro dominio corre en el sitio | `scripts/copy-ort.mjs`, `lib/ocr/browser.ts` |
| Proxy de fotos `/api/img`: no sigue redirecciones a otros hosts, tiempo límite, tope de 8 MB, sin SVG | `app.ts` |
| Cron de avisos: si falta `CRON_SECRET`, corre máximo una vez cada 12 h | `app.ts` |
| GitHub Actions: el token de cada trabajo solo lee el repo; los datos que se escriben al correr un flujo a mano ya no se pegan dentro del script | `.github/workflows/*` |
| Links externos de la ficha solo si son `https://` | `app/card/[id].tsx` |

Las pruebas de punta a punta (CI `e2e`) corren con las mismas cabeceras que producción, así que si algo nuevo choca con la CSP, la prueba falla antes de publicar.

## Si agregas algo nuevo

- Un script, fuente o servicio de otro dominio: agrégalo en `scripts/security-headers.mjs` (o mejor, sírvelo desde el sitio).
- Una ruta de la API que manda correos, crea cosas o revisa contraseñas: ponle `limit(...)` de `security.ts`.
- Un flujo de Actions con datos que se escriben a mano: pásalos por `env:`, nunca `${{ inputs.x }}` dentro de `run:`.

## Pendiente de Ogar (cuentas y llaves)

1. **Vercel > micolector > Settings > Environment Variables:** agregar `CRON_SECRET` (cualquier texto largo al azar, por ejemplo de un generador de contraseñas). Vercel lo manda solo al cron.
2. **Vercel:** si existe `CORS_ORIGIN` con `*`, borrarla (ya no hace falta).
3. **Verificación en dos pasos (2FA)** en GitHub, Vercel, Neon, Resend, Apify y la cuenta eBay del proyecto.
4. **GitHub > Settings > Branches:** proteger `main` (no borrar ni forzar push).
