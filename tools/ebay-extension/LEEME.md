# Ventas de eBay con la extensión (PC de Ogar)

## Versión 4.0 (8 dic 2026): recorrido unificado

Hay un solo botón: **Iniciar el recorrido**. Por carta, la extensión busca primero las que están en portafolios, luego las fichas que alguien visitó y al final las que llevan 20 días sin actualizar precio. La fila del servidor conserva ese orden.

En esa misma pasada consulta las ventas raw de eBay en los idiomas disponibles, PSA 10 y PSA 9, y PriceCharting para raw japonés y PSA 10/9 cuando la carta ya tiene una ficha enlazada. eBay y PriceCharting se leen desde el navegador normal con tu sesión. Si aparece una verificación o captcha, la corrida se detiene.

En la ficha del sitio, el raw inglés sigue usando el mercado de TCGplayer. En cartas japonesas se usa el precio raw más reciente entre PriceCharting y eBay. Para PSA 10 se prefiere eBay cuando tiene precio; PriceCharting queda como respaldo. Las últimas ventas del cuadro raw combinan los idiomas disponibles.

La pestaña **Cartas actualizadas** guarda en esta PC qué carta se procesó, cuándo, por qué estaba en la fila y qué fuentes se guardaron. Puedes descargar esa lista como CSV.

Para aplicar esta versión a la extensión desempaquetada: abre `edge://extensions` (o `chrome://extensions`) y pulsa **Recargar** en MiColector. No se borra el token ni la programación guardada.

Las notas de versiones anteriores describen el recorrido viejo; esta sección es la vigente.

## Historial anterior a 4.0

eBay pide iniciar sesión para ver las **vendidas**, y al navegador controlado por un programa (Playwright) le pone captcha.
Por eso la lectura semanal la hace una **extensión** en tu Edge o Chrome normal: usa tu sesión de eBay tal cual,
sin controlar el navegador desde fuera y sin saltarse nada.

## Cómo cuida la cuenta y las búsquedas

- Corre **una vez por semana** (día y hora que elijas). Si la PC estaba apagada, corre la siguiente vez que abras el navegador.
- Nunca dos corridas en menos de 20 horas.
- **60 cartas por semana** de inicio (se puede subir hasta 600, pero más búsquedas = más riesgo), una búsqueda cada **15 a 25 segundos** (unos 20 minutos en total).
- Solo busca cartas que alguien abrió y no tienen ventas recientes (la misma fila de MiColector de siempre).
- Si eBay pide captcha o iniciar sesión, **se detiene y se apaga sola** (ícono con "!"). Tú la vuelves a encender cuando quieras.
- Abre su propia pestaña de eBay fijada y en segundo plano, y la cierra al terminar.

## Una sola vez

1. Te recomiendo un **perfil de Edge aparte** (Edge › tu foto › Agregar perfil › "MiColector") para no mezclar tu eBay personal.
   En ese perfil entra a ebay.com con la **cuenta de eBay del proyecto** y marca "Stay signed in".
2. Copia la carpeta `tools/ebay-extension` a tu PC (ya está en `Documentos\MiColector-eBay`).
3. En ese perfil abre `edge://extensions` (en Chrome `chrome://extensions`), activa **Modo de desarrollador**,
   toca **Cargar desempaquetada** y elige la carpeta.
4. Toca el ícono de la extensión (fíjalo en la barra con el clip):
   - Pega el **token**: es `EBAY_INGEST_TOKEN` (Cloudflare › Workers › micolector › Settings › Variables and Secrets; si no lo tienes guardado, se genera uno nuevo ahí).
   - Elige día y hora, marca **Encendida** y toca **Guardar**.
   - Para probar, toca **Correr ahora** y deja el navegador abierto unos 20 minutos.

El navegador tiene que estar abierto (puede estar minimizado) a la hora elegida.

## Si se apaga sola

- "eBay pidió iniciar sesión": entra de nuevo a eBay en ese perfil y vuelve a marcar **Encendida**.
- "eBay pidió verificación": no resuelvas nada desde la extensión; espera unos días y vuelve a encenderla.
  Si pasa seguido, baja las cartas por semana.

## Versión 1.1: PriceCharting (5 dic 2026)
Después de eBay también lee los precios de PriceCharting de los sets japoneses (One Piece, Fusion World y Gundam), 40 sets por semana, despacio. Para actualizar: copia estos archivos sobre tu carpeta de la extensión y en edge://extensions toca "Recargar" en la extensión. Guía completa en docs/ebay-extension.md del repo.

## Versión 2.0: página de registro en vivo (6 dic 2026)
- **Por qué fallaba**: el trabajo corría colgado del "fondo" de la extensión, y Edge lo duerme a los pocos minutos.
  La corrida se quedaba a medias sin avisar y la extensión creía que seguía "corriendo" hasta 3 horas
  (al tocar Correr decía "Ya está corriendo" y no hacía nada), sobre todo con un solo valor / una sola parte.
- Ahora el trabajo lo hace la **página de registro** (botón "Abrir registro en vivo" en la ventanita). Se queda abierta en una
  pestaña fijada y muestra cada búsqueda, cada respuesta de eBay/PriceCharting/MiColector y cada error con su detalle
  (toca la línea para ver el detalle). Se puede filtrar, buscar, descargar como .txt y detener.
- Cuadro **Avance de precios**: cuántas cartas faltan al empezar (sueltas, PSA 10, PSA 9), cuántas se revisaron y cuántas siguen faltando.
- Reintentos: fallas de red o 5xx se reintentan 4 veces (20 s, 40 s, 80 s); los envíos a MiColector 5 veces. Lo que no se
  pudo subir se guarda y se sube al empezar la siguiente corrida. Si 3 cartas seguidas fallan, se detiene.
- Corridas largas: puede ser diaria o semanal, hasta 600 cartas y 300 sets, con espera y descansos configurables (sección "Ritmo").
  Las pestañas de trabajo se marcan para que Edge no las duerma, y si una se cierra se abre otra.
- Si eBay o PriceCharting piden captcha, verificación o sesión, se detiene, lo anota en rojo y (eBay) se apaga sola. No se evade nada.
- runner.js y runner-pc.js ya no se usan. Respaldo de la 1.1 en Documentos\micolector-ebay-extension-respaldo-1.1.

## Versión 2.1: PSA por carta en PriceCharting (6 dic 2026)
- Busca sets de todos los juegos (inglés y japonés). De las japonesas de One Piece, Fusion World y Gundam toma el precio suelto; de las inglesas solo aprende qué carta es cuál (el precio suelto sigue de TCGplayer).
- Después de los sets abre carta por carta (hasta "Cartas PSA PC" por corrida, 150 de inicio, con la misma pausa que eBay) y sube el precio PSA 10, las últimas 3 ventas PSA 10 y las ventas de grado 9 (MiColector deja solo las PSA 9 y saca su mediana).
- El orden lo pone MiColector: primero cartas de portafolios, luego las que alguien abrió, luego por popularidad.
- Pon 0 en "Cartas PSA PC" para apagarlo. Si PriceCharting pide verificación, se detiene igual que antes.

## Versión 2.2: eBay actualiza todo (6 dic 2026)
- **PriceCharting** = sets que falten (japonesas: precio suelto) y luego carta por carta PSA 10 y PSA 9 (inglesas y japonesas). Las inglesas nunca toman precio suelto de aquí: ese sigue de TCGplayer.
- **eBay** = actualizar últimas ventas de todo: primero tus portafolios y las cartas que alguien abrió, luego por popularidad (juego, set, las más caras), en suelta, PSA 10 y PSA 9. Lo que ya buscó vuelve a la fila a los 7 días. "Cartas eBay" dice cuántas busca cada vez.
- Las ventas de eBay y de PriceCharting de la misma carta y grado se juntan; el precio sale de las 3 más recientes y lo pone la corrida que pasó al último. En inglesas sueltas eBay solo deja las ventas (el precio sigue de TCGplayer).

## Versión 3.0 (6 dic 2026)
- eBay: la fila sale en este orden: tus portafolios, cartas que alguien abrió, PSA 10 de todos los juegos (por turnos, el más popular primero), luego PSA 9 y al final sueltas. Lo ya buscado vuelve a los 60 días.
- PriceCharting: sets que falten (japonesas: precio suelto) y PSA 10 / PSA 9 carta por carta (inglesas y japonesas), también cada 60 días.
- Para actualizar: copia esta carpeta encima de la tuya y en edge://extensions toca "Recargar".

## Versión 3.1 (6 dic 2026)
- PriceCharting: Pokémon Japón no toma precio suelto (ya viene gratis de TCGplayer); solo su PSA 10 / PSA 9, y después de todos los demás juegos (suelto japonés y PSA inglés y japonés). Tus portafolios y las cartas abiertas siguen primero.

## Versión 3.2 (6 dic 2026)
- PriceCharting carta por carta: con **una sola página** se guardan PSA 10 y PSA 9 juntos, en el idioma de esa carta (inglesa o japonesa). Ya era así; ahora también cuando la página no trae ventas PSA 9 (por ejemplo, solo CGC/BGS 9): ese grado queda como "buscado sin ventas" y la fila de eBay no lo vuelve a pedir hasta los 60 días.
- Registro más claro: "N ventas PSA 9 (de M de grado 9)" cuenta solo las que MiColector usa, y después de subir cada tanda dice qué guardó: "Guardado Meowth (inglés): PSA 10 $457.00 · PSA 9 $120.00".

## Versión 3.3 (7 dic 2026)
- **Por qué lee sets de Pokémon con "0 con precio"**: no busca PSA ni precio ahí. Los sets en inglés solo sirven para aprender qué carta de PriceCharting es cuál; con eso después lee su PSA 10 y PSA 9 carta por carta. El precio suelto inglés sigue de TCGplayer, por eso "0 con precio" es normal en esos sets.
- MiColector ahora pone **primero los sets que traen cartas pedidas** (tus portafolios y fichas abiertas) y vuelve a leer los sets en inglés cada **90 días** (antes 30), así ya no se repiten tanto.
- **Registro más claro**: cada set dice juego, idioma, si busca precio suelto (raw) o solo empata para PSA, y por qué toca (cartas pedidas, nunca leído, actualizar, reintento). Cada carta PSA dice set, juego y por qué (portafolio, abierta, popularidad). eBay dice nombre, número, set y grado (suelta, PSA 10, PSA 9). Si un set no empata ninguna carta sale en amarillo.
- **Pestaña "Lista de espera"** junto a "Registro": lo que esta corrida tiene por escanear (se va marcando en vivo), las cartas pedidas bajo demanda con lo que les falta en eBay y PriceCharting (las nuevas salen con "NUEVA" y se anotan en el registro), y cuánto sigue en cada fila. Se actualiza sola cada minuto mientras la ves.
- Necesita que MiColector tenga publicado el PR 100; sin eso la extensión sigue funcionando, solo que el registro adivina el tipo de set por su nombre y la lista de espera avisa que falta publicar.

## Versión 3.4 (7 dic 2026): qué hace la extensión y qué hace el servidor
El código de la extensión no cambia (solo versión y esta guía); lo nuevo está en el servidor (PR 110).

| Precio | Quién lo trae |
| :--- | :--- |
| Suelta inglesa y Pokémon Japón (TCGplayer) | Servidor Oracle, lunes 4 a.m. |
| Suelta japonesa One Piece / Fusion World / Gundam (PriceCharting, por set) | Extensión |
| Suelta japonesa Digimon / Union Arena (eBay) | Extensión |
| PSA 10 / PSA 9 de todo (PriceCharting carta por carta, y eBay) | Extensión |
| Últimas ventas de la ficha | Extensión (eBay + PriceCharting juntas) |

- **Por qué no lo hace todo el servidor**: probado el 7 dic, PriceCharting le contesta 403 con verificación de Cloudflare al servidor, y eBay pide sesión. No se evade nada, así que eso sigue en tu navegador.
- **Ya no se pisan**: el precio de la corrida más reciente (eBay o PriceCharting) reemplaza al otro solo en la semana actual; las semanas pasadas se quedan en la gráfica (antes PriceCharting borraba todo el historial de eBay). Y PriceCharting ya no relee por popularidad las PSA que eBay trajo en los últimos 60 días.
- **Lo que subes aparece en listas al día siguiente**: el servidor corre a diario a las 9 a.m. (CDMX), revisa lo que subió la extensión, rearma Explorar y los sets, y manda los avisos de alertas. La ficha de la carta lo muestra al momento.
- Para actualizar: copia `manifest.json` y `LEEME.md` sobre tu carpeta y toca "Recargar" en edge://extensions. Respaldo de la 3.3 en Documentos\micolector-ebay-extension-respaldo-3.3.

## Versión 3.5 (8 dic 2026): primero lo bajo demanda
Cada corrida ahora va en **dos vueltas**:
1. **Bajo demanda**: primero los sets de PriceCharting que traen cartas de portafolios o fichas abiertas, luego el PSA 10 / PSA 9 de esas cartas carta por carta, y luego sus ventas de eBay (sueltas y PSA).
2. **Lo pendiente del sitio**: el relleno de eBay por popularidad, después los sets nuevos o por actualizar de PriceCharting y el PSA por popularidad.

- Los topes de la ventanita (cartas eBay, sets PC, cartas PSA PC) son para toda la corrida: lo que use la primera vuelta se descuenta de la segunda.
- "Solo eBay" y "Solo PriceCharting" también hacen las dos vueltas, cada uno con lo suyo.
- El registro marca cada vuelta ("--- 1ª vuelta · bajo demanda ---") y las barras dicen [bajo demanda] o [resto del sitio].
- Si eBay o PriceCharting piden verificación en la primera vuelta, esa fuente ya no corre en la segunda.
- Necesita el PR 112 publicado (la fila de eBay dice si la carta es de portafolio, abierta o relleno). Sin eso, eBay va en su orden de siempre (que ya ponía portafolios primero) y lo avisa en amarillo.
- Para actualizar: copia `registro.js`, `manifest.json` y `LEEME.md` sobre tu carpeta y toca "Recargar" en edge://extensions. Respaldo de la 3.4 en Documentos\micolector-ebay-extension-respaldo-3.4.
