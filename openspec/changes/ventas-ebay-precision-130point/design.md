# Design

## Context

Motivo en proposal.md. Estado actual que importa:

- **Quién lee eBay**: solo la extensión en la PC de Ogar (Edge, perfil aparte con la cuenta de eBay del proyecto). El VPS no puede: eBay pide sesión para ver vendidas (probado 7 dic). Versión actual 4.4: por carta busca raw, PSA 10 y PSA 9; lee relacionados y compara fotos (`imagen.js`).
- **Qué manda la extensión**: `POST /ebay/results` con `cards: [[título, precio, leyenda, foto], ...]`. La extensión toma el texto de `.s-card__price`; en una oferta aceptada ese texto es el precio de lista tachado. No manda número de artículo ni la fila de atributos donde eBay pone "Best offer accepted".
- **Cómo se guarda**: `saleFromParts` (src/ebay.ts) arma `Sale {price, date, title, src?}`; `saveResult` (src/sync/ebay-queue.ts) une con lo guardado (`mergeSales`, por día + precio), guarda las 10 más recientes en `ebay_sales.sales` (jsonb) y la mediana de 3 en `avg_price`; luego `observePrice` + `selectWinningPrice` (src/pricing.ts, migración 028) deciden la fuente visible.
- **Reglas de fuentes** (Ogar, 6 dic): raw inglés = TCGplayer (eBay solo deja ventas); PSA 10/9 y raw japonés = PriceCharting + eBay, gana la más reciente. Este cambio no cambia esas reglas, solo hace más exacto el precio de eBay.
- **Regla del proyecto**: nunca evadir bloqueos (captcha, sesión, Cloudflare); ante uno, se detiene.

### Cómo consigue 130point sus datos (investigado 11 dic 2026)

- Sus datos son ventas de eBay (90 días, "as per eBay's available sales history") más casas de subasta (Goldin, Fanatics/PWCC, Heritage, Pristine, MySlabs). Muestra el precio real de las ofertas aceptadas; no publica cómo lo obtiene.
- Lo único oficial de eBay que muestra el precio real de una oferta aceptada es **Investigación de productos (Product Research, antes Terapeak)** en Seller Hub: gratis para vendedores, 3 años de historial y "Actual sold price (incl. the accepted price for Best Offer listings)" (eBay Seller Centre, oct 2024; ayuda de eBay id 4853). Es casi seguro que servicios como 130point se apoyan en esa información o en APIs de eBay con permiso.
- La API oficial de vendidas de eBay (Marketplace Insights) es de acceso restringido y pide aprobación de negocio; no es realista para nosotros ahora.

## Goals / Non-Goals

**Goals:**
- Que ninguna oferta aceptada cuente con su precio de lista.
- Recuperar el precio real de las ofertas desde eBay mismo cuando la cuenta lo permita.
- Identificar cada venta por número de artículo para no duplicarla.
- Mantener la extensión 4.4 funcionando mientras no se actualice (formato viejo aceptado).

**Non-Goals:**
- Scraper de 130point (ver Decisión 1).
- Casas de subasta (Goldin, Heritage, etc.): quedan para otro cambio si Ogar lo pide.
- BGS/CGC/TAG: seguimos solo con raw, PSA 10 y PSA 9.
- Cambiar qué fuente gana en cada idioma/grado.
- Correr eBay desde el VPS.

## Decisions

### 1. No scrapear 130point; leer eBay directo

Alternativas evaluadas:

| Opción | Precisión | Riesgo | Costo |
| :--- | :--- | :--- | :--- |
| A. Scraper local de 130point | Igual a 130point | robots.txt prohíbe `/api/`; sin términos publicados ni licencia para reusar sus datos en una app de paga; los scrapers conocidos (Apify) piden proxy residencial = evadir bloqueos; si cambian su sitio se rompe | Gratis |
| B. Pedir a 130point un acuerdo de datos | Igual | Bajo | Desconocido; Ogar tendría que escribirles |
| C. eBay vendidas + Product Research con la extensión (elegida) | Igual en eBay (misma fuente, oferta real) | Acuerdo de usuario de eBay prohíbe herramientas automatizadas sin permiso; Ogar ya aceptó ese riesgo para vendidas | Gratis |
| D. API de pago con precio de oferta (p. ej. SellerComps `bestOfferPrice=true`) | Igual en eBay | Bajo | De paga; Ogar no quiere gastar |
| E. Marketplace Insights API de eBay | Alta | Bajo | Requiere aprobación de eBay que no dan a apps chicas |

Se elige C porque es la misma fuente que 130point, gratis y ya tenemos la extensión con sesión. A se descarta por la regla de no evadir y porque no agrega datos que no podamos leer de eBay. B y D quedan anotadas como plan B.

### 2. Detectar la oferta aceptada en la búsqueda de vendidas

La extensión 4.5 manda por tarjeta un objeto (además de aceptar el arreglo viejo):
`{ t: título, p: texto del precio, c: leyenda, img, item: número de artículo (del enlace /itm/<n>), strike: bool (precio tachado), attrs: texto de las filas de atributos }`.
La API decide el tipo: `oferta` si `attrs` o `c` contienen "Best offer accepted" / "Oferta aceptada" o el precio viene tachado; `subasta` si hay "bids"/"pujas"; si no, `compra`. La lógica vive en la API (no en la extensión) para poder corregirla sin tocar la PC de Ogar, y se prueba con HTML guardado en `apps/api/test/fixtures/`.

### 3. Campos nuevos dentro de `Sale`, sin tabla nueva

`Sale` gana campos opcionales: `item?: string`, `kind?: "subasta" | "compra" | "oferta"`, `list?: number` (precio de lista), `hidden?: true` (oferta sin precio real; en ese caso `price` = lista para mostrarla). Se guardan en el mismo `ebay_sales.sales` jsonb, que sube de 10 a 20 ventas por carta/grado para que las ocultas no saquen a las útiles. Alternativa: tabla `ebay_sold_items` con una fila por artículo. Se descarta por ahora: más migración y más cambios en `recheckSaved`, y el volumen (20 por carta/grado) cabe bien en jsonb. Si luego se quiere historial largo de Product Research, se hace la tabla en otro cambio.

### 4. Unión y mediana

- `mergeSales`: si ambas ventas tienen `item`, se unen por `item` y gana la que trae precio real; si no, día + precio como hoy.
- `average`: ignora `hidden`. Si después de ignorarlas no queda ninguna, `saveResult` guarda estado `oculta` (nuevo valor de `status`) en vez de `none`, para que la fila sepa que hay ventas pero falta resolverlas.
- `recheckSaved` y `dropByPrice` respetan los campos nuevos (no tiran `item`/`kind`).

### 5. Product Research como fuente opcional en la extensión

- Página: `https://www.ebay.com/sh/research?marketplace=EBAY-US&tabName=SOLD&keywords=<búsqueda>&dayRange=90`. La extensión la abre en su pestaña de trabajo con la sesión del perfil, igual que hoy con vendidas, y lee el resultado de la página ya cargada (el detalle exacto, DOM o la respuesta JSON que la página misma pide, sale de la prueba de la tarea 1).
- Uso: (a) **resolver ofertas**: para cartas con ventas `oferta` ocultas, una búsqueda en Product Research por la misma consulta; si aparece el artículo, se manda su precio real; (b) **opcional** como búsqueda principal para cartas de portafolio, porque trae 90 días a 3 años.
- Envío: `POST /ebay/offers` `{token, offers: [{product_id, lang, grade, item, price, date}]}`; la API solo actualiza ventas que ya existen con ese `item` y `hidden`, y valida `price <= list`.
- Fila: `GET /ebay/offers/queue?limit=` devuelve cartas con ofertas ocultas, portafolios → abiertas → popularidad, con su consulta y los `item` pendientes.
- Ritmo: mismas pausas que eBay (15-25 s), tope propio por corrida en la ventanita ("Ofertas PR", 30 de inicio). Si Product Research pide registro como vendedor, verificación o sesión, se apaga esa fuente y sigue lo demás.

### 6. Ficha

`GET /cards/:id/ebay` ya regresa `sales`; con los campos nuevos la app pinta la etiqueta de tipo y, en ofertas ocultas, la lista tachada con "precio oculto". Textos por `tr()` con su inglés en `i18n-en.ts`.

## Risks / Trade-offs

- [La cuenta del proyecto no tiene Seller Hub o eBay pide datos de vendedor (identidad, pago) para activarlo] → Lo hace Ogar (cuentas/pagos son de él). Sin eso, el cambio igual mejora la precisión: las ofertas ocultas dejan de contar.
- [Product Research cambia su página o su API interna] → La lectura se aísla en una función de la extensión con su propia prueba en el registro; si falla, se apaga la fuente y sigue la búsqueda normal.
- [Más páginas leídas con la misma cuenta = más riesgo de bloqueo o suspensión] → Tope bajo de ofertas por corrida, solo cartas con ofertas pendientes de portafolio/abiertas primero, alto total ante captcha. Ogar decide si sube el tope.
- [Excluir ofertas ocultas deja algunas cartas con menos de 3 ventas] → Se muestra igual con 1-2 ventas (regla actual); la fila prioriza resolverlas.
- [eBay cambia la etiqueta "Best offer accepted"] → Detección por varias señales (texto en inglés/español y precio tachado) y fixtures de HTML real en pruebas.
- [Términos de eBay] → El Acuerdo de usuario (efectivo 20 feb 2026) prohíbe "robot, spider, scraper ... or other automated means" sin permiso. Ogar aceptó ese riesgo el 3 dic para vendidas; este cambio lo extiende a Product Research con la misma cuenta. Se le recuerda en el PR.

## Migration Plan

1. API primero (acepta formato viejo y nuevo, nuevos endpoints). Publicar con el flujo normal; no hace falta migración de esquema (solo el nuevo valor `oculta` en `status`, que es texto libre).
2. Ventas ya guardadas: no se pueden reclasificar (no tenemos su número de artículo). Se quedan como están y se van reemplazando con las siguientes corridas (vuelven a la fila a los 60 días, antes si están en portafolio).
3. Extensión 4.5 en la PC de Ogar, con respaldo de la 4.4 en Documentos\micolector-ebay-extension-respaldo-4.4 y copia en archivos del proyecto.
4. Reversa: la extensión 4.4 sigue funcionando contra la API nueva; para volver basta recargar la 4.4.

## Open Questions

- ¿La cuenta de eBay del proyecto ya puede abrir Seller Hub › Investigación, o hay que activarla como vendedor? Se responde en la tarea 1; no cambia el plan porque Product Research es opcional.
- ¿Cuántas búsquedas de Product Research al día tolera eBay sin pedir verificación? Se mide en la prueba y se ajusta el tope.
