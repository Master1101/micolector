# Proposal

## Why

Los precios de ventas de eBay que guardamos (raw y PSA 10/9) no son tan precisos como los de 130point. La razón principal: cuando una venta se cerró con **oferta aceptada (Best Offer)**, eBay muestra en la búsqueda de vendidas el precio de lista tachado, no el que realmente se pagó, y hoy la extensión y la API toman ese precio de lista como si fuera la venta. Eso infla la mediana justo en cartas caras y PSA, donde las ofertas son más comunes. Además no guardamos el número de artículo de eBay, así que no podemos quitar duplicados con certeza ni distinguir subasta, compra directa u oferta.

Ogar pidió tener la precisión de 130point: o un scraper de 130point, o sacar los datos como ellos.

## What Changes

- **No se hace scraper de 130point.** Se evaluó (ver design.md): 130point no publica términos ni API pública, su robots.txt prohíbe `/api/` (de ahí sale su búsqueda), los scrapers que existen necesitan proxies residenciales (eso es evadir bloqueos, contra la regla del proyecto) y sus datos son de eBay, así que copiarlos no da nada que no podamos leer de la fuente. 130point queda solo como referencia manual para comparar.
- **Se leen las ventas "como ellos", desde eBay**, con la extensión que ya corre en la PC de Ogar con la cuenta de eBay del proyecto:
  - Cada venta guarda su **número de artículo**, su **tipo** (subasta, compra directa u oferta aceptada), el **precio de lista** y el **precio final**.
  - Las ventas con oferta aceptada cuyo precio real no se conoce quedan marcadas como **"oferta, precio oculto"** y **no entran a la mediana**.
  - Nueva fuente opcional: **Investigación de productos de eBay (Product Research, antes Terapeak)** en Seller Hub, que eBay da gratis a vendedores, muestra el precio real de las ofertas aceptadas y tiene 3 años de historial. Si la cuenta del proyecto tiene acceso, la extensión lo usa para resolver las ofertas y traer más ventas; si no, sigue con la búsqueda de vendidas normal.
- Las ventas se **unen por número de artículo** (ya no por día + precio cuando hay número), así no se repiten entre búsquedas, búsquedas relacionadas y Product Research.
- La ficha de la carta muestra en **Últimas ventas** el tipo de venta (Subasta / Compra / Oferta) y, si fue oferta, el precio real o "precio oculto".
- La fila de la extensión prioriza resolver las ofertas ocultas de cartas en portafolios y fichas abiertas.
- Cambios a la extensión: **solo en la PC de Ogar** (Documentos\micolector-ebay-extension), con respaldo de la 4.4; nada de la extensión se sube a GitHub.

## Capabilities

### New Capabilities
- `ventas-ebay`: cómo se capturan, validan, unen y convierten en precio las ventas vendidas de eBay (raw y PSA), incluyendo tipo de venta, ofertas aceptadas y la fuente Product Research.
- `ventas-ficha`: cómo se muestran las últimas ventas en la ficha de la carta (tipo de venta, oferta con precio real u oculto).

### Modified Capabilities
<!-- No hay specs existentes en openspec/specs/. -->

## Impact

- **API** (`apps/api`): `src/ebay.ts` (tipo `Sale`, `saleFromParts`, `mergeSales`, `average`), `src/sync/ebay-queue.ts` (`saveResult`, fila), `src/app.ts` (`POST /ebay/results` acepta campos nuevos por venta; endpoint nuevo para ofertas pendientes). Sin tabla nueva: los campos nuevos viajan dentro de `ebay_sales.sales` (jsonb). Una migración pequeña solo si hace falta un índice o una columna de conteo de ofertas pendientes.
- **App** (`apps/app`): ficha `card/[id].tsx`, `lib/api.ts`, textos nuevos en i18n (`i18n-en.ts`).
- **Extensión** (PC de Ogar, versión 4.5): lee tipo de venta, número de artículo y precio tachado de cada tarjeta de vendidas; modo Product Research opcional.
- **Compatibilidad**: la API sigue aceptando el formato viejo de la extensión (`[título, precio, leyenda, foto]`); las ventas viejas sin número de artículo se siguen uniendo por día + precio.
- **Riesgo de cuenta**: el Acuerdo de usuario de eBay (vigente desde 20 feb 2026) prohíbe herramientas automatizadas sin permiso de eBay. Ogar ya aceptó ese riesgo para las vendidas (3 dic 2026); este cambio no lo agranda mucho, pero Product Research sería una página más leída con la misma cuenta. Se mantienen ritmo lento, una sola cuenta del proyecto y alto total ante captcha o sesión.
