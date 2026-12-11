# Tasks

## 1. Prueba previa (sin código del repo)

- [ ] 1.1 Con la cuenta de eBay del proyecto, en el perfil de Edge de la extensión, abrir 3 búsquedas de vendidas con ofertas aceptadas (p. ej. una PSA 10 de One Piece y una de Pokémon) y guardar su HTML en `apps/api/test/fixtures/ebay-vendidas-oferta-*.html`; verificar que cada archivo contiene una tarjeta con "Best offer accepted"/"Oferta aceptada" y su enlace `/itm/<número>`.
- [ ] 1.2 Abrir Seller Hub › Investigación (Product Research) con esa cuenta; anotar en design.md si abre o pide activarse como vendedor. Si pide datos de identidad o pago, avisar a Ogar y seguir con el grupo 2 (Product Research queda apagado). Verificación: nota en design.md con fecha y resultado.
- [ ] 1.3 Si abre: buscar a mano los mismos artículos de 1.1 y confirmar que muestra el precio real de la oferta; guardar la página (o la respuesta JSON que pide la propia página) en `apps/api/test/fixtures/ebay-research-*.{html,json}`. Verificación: el precio real aparece y es menor o igual al tachado.

## 2. API: tipo de venta y ofertas ocultas

- [ ] 2.1 En `apps/api/src/ebay.ts` extender `Sale` con `item`, `kind`, `list`, `hidden` y crear `saleFromCard()` que acepte el arreglo viejo y el objeto nuevo `{t,p,c,img,item,strike,attrs}`; pruebas en `test/ebay.test.ts` con los fixtures de 1.1 (oferta, subasta, compra, formato viejo). Verificación: `npm test -w api -- ebay.test`.
- [ ] 2.2 `mergeSales` une por `item` cuando ambos lo tienen (gana el precio real) y por día + precio si no; `average` ignora `hidden`. Pruebas: misma venta en exacta y relacionados cuenta una vez; caso de la spec (100, oculta 150, 110, 105 → 105). Verificación: `npm test -w api -- ebay.test`.
- [ ] 2.3 En `src/sync/ebay-queue.ts`: `saveResult` guarda hasta 20 ventas y estado `oculta` cuando solo hay ofertas ocultas; `recheckSaved` y `dropByPrice` conservan los campos nuevos. Pruebas en `test/ebay-queue.test.ts`. Verificación: `npm test -w api -- ebay-queue`.
- [ ] 2.4 `POST /ebay/results` (src/app.ts) usa `saleFromCard` para ambos formatos; prueba de API con formato viejo y nuevo en `test/api.test.ts`. Verificación: `npm test -w api -- api.test` y `npm run typecheck -w api`.

## 3. API: resolver ofertas

- [ ] 3.1 `GET /ebay/offers/queue?limit=` (token de ingesta, mismo límite de intentos que `/ebay/results`): cartas con ventas `hidden`, portafolios → abiertas → popularidad, con consulta, grado, idioma e `item` pendientes. Pruebas: orden y 401 con token malo. Verificación: `npm test -w api -- ebay-queue`.
- [ ] 3.2 `POST /ebay/offers` `{token, offers:[{product_id, lang, grade, item, price, date}]}`: actualiza solo ventas existentes con ese `item` y `hidden`, rechaza `price > list`, recalcula mediana y llama `observePrice` + `selectWinningPrice`. Pruebas con el caso de la spec (95 con lista 120 entra; 130 con lista 120 se rechaza). Verificación: `npm test -w api`.
- [ ] 3.3 Documentar formato nuevo, endpoints y estado `oculta` en `docs/ebay-extension.md`, incluida la evaluación de 130point (por qué no se scrapea). Verificación: el doc describe ambos formatos de tarjeta y los dos endpoints.

## 4. App: ficha

- [ ] 4.1 En `apps/app/src/lib/api.ts` agregar los campos nuevos al tipo de venta; en `app/card/[id].tsx` mostrar etiqueta Subasta/Compra/Oferta y, en ofertas ocultas, lista tachada con "precio oculto" y aviso de que no cuenta. Textos con `tr()` y su inglés en `i18n-en.ts`. Verificación: `npm run typecheck -w app`, `npm run lint -w app`, `npm run i18n`.
- [ ] 4.2 Captura local de la ficha con una venta de cada tipo (ver memoria capturas-locales) en escritorio y celular. Verificación: capturas adjuntas en el PR.

## 5. Extensión 4.5 (solo en la PC de Ogar)

- [ ] 5.1 Respaldar la 4.4 en `Documentos\micolector-ebay-extension-respaldo-4.4`. Verificación: carpeta existe con todos los archivos.
- [ ] 5.2 `parseEbay` en `registro.js` manda el objeto nuevo por tarjeta (número de artículo de `/itm/<n>`, precio tachado, texto de atributos). Verificación: en el registro, una búsqueda con ofertas dice "N ofertas (precio oculto)" y la respuesta de MiColector las cuenta.
- [ ] 5.3 Si 1.2 salió bien: fuente "Product Research" con casilla en la ventanita y tope "Ofertas PR" (30); lee `/ebay/offers/queue`, busca en Product Research y manda a `/ebay/offers`; se apaga sola ante registro de vendedor, sesión o verificación. Verificación: corrida de prueba con 5 cartas, registro muestra precios reales enviados y la ficha deja de mostrar "precio oculto" en esas ventas.
- [ ] 5.4 Actualizar `LEEME.md` de la extensión (sección 4.5) y copiar la versión a `/mnt/project-files/ebay-extension-4.5/`. Verificación: Ogar recarga en edge://extensions y la ventanita muestra versión 4.5.

## 6. Integración

- [ ] 6.1 Correr la skill `verificar` (typecheck, lint, i18n y pruebas de api y app). Verificación: todo en verde.
- [ ] 6.2 Comparar 10 cartas PSA 10 de portafolio contra 130point a mano (solo consulta manual): precio de eBay antes y después del cambio. Verificación: tabla en el PR con la diferencia; se espera que las cartas con ofertas queden más cerca de 130point.

## Workflow follow-up

- Ogar revisa el PR del plan; con su visto bueno se corre `/openspec-apply-change`.
- Al terminar y publicar, archivar con `/openspec-archive-change`.
- Plan B si Product Research no está disponible y Ogar quiere el precio real de todas las ofertas: escribir a 130point pidiendo acuerdo de datos, o evaluar una API de paga.
