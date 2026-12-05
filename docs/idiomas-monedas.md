# Idioma y moneda

El sitio está en **español e inglés** y muestra precios en **~40 monedas**.

## Cómo se elige por defecto
- **Idioma:** lo que la persona eligió (se guarda en el navegador) > `?lang=en` en la URL > idioma del dispositivo (es/en) > país (región del idioma o zona horaria; países de habla hispana = español) > inglés.
- **Moneda:** la elegida > país que ve Vercel por IP (`/api/geo`, encabezado `x-vercel-ip-country`, no se guarda) > región del idioma o zona horaria > MXN. Si la moneda no tiene tipo de cambio se muestran dólares.
- El botón `ES · MXN ▾` del menú (arriba en escritorio y celular) abre la ventana para cambiar ambos.

## Traducciones
- Los textos se escriben en español dentro de `tr("…")` (o `trn(n, "{n} carta", "{n} cartas")` para plurales), de `apps/app/src/lib/i18n.tsx`.
- El inglés está en `apps/app/src/lib/i18n-en.ts` con el texto en español como llave. Variables con `{nombre}`.
- `npm run i18n` (también en CI) falla si un texto no tiene traducción.
- Nombres de cartas, sets y juegos **no** se traducen (vienen como están impresos).
- Los errores de la API llegan en español y la app los traduce (mismas llaves o `EN_PATTERNS`).
- Cambiar de idioma en la web recarga la página. En la app de celular, los textos fijos de módulo se actualizan al reabrirla.
- Las páginas legales en inglés avisan que la versión en español es la que vale.

## Tipos de cambio
- `refreshFx()` (al final del sync semanal): Banco Central Europeo vía Frankfurter (~30 monedas) y, para ARS, CLP, COP, PEN, UYU, CRC, GTQ, DOP, BOB y PYG, ExchangeRate-API (open.er-api.com, gratis con atribución, mencionada en Ayuda).
- Todas en `fx_rates` (unidades por 1 USD). `/api/fx` las devuelve.
