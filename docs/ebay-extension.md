# Ventas de eBay y precios de PriceCharting con la extensión (PC de Ogar)

## Versión vigente: recorrido 4.0

La extensión tiene un solo botón para iniciar el recorrido. El servidor ordena las cartas por portafolios, fichas visitadas y precios vencidos (20 días). En cada carta se consulta eBay raw por los idiomas disponibles y PSA 10/9; también PriceCharting raw japonés y PSA 10/9 si existe una ficha emparejada.

Los precios se guardan al terminar cada fuente. La ficha usa TCGplayer para raw inglés; para raw japonés elige el registro más reciente entre PriceCharting y eBay; para PSA 10 prefiere eBay y usa PriceCharting como respaldo. El registro de la extensión mantiene una lista local de cartas actualizadas y permite exportarla a CSV.

Los apartados de versiones anteriores documentan el flujo antiguo. Para instalar el código de la carpeta local, recarga MiColector en edge://extensions o chrome://extensions.

## Guía histórica (versiones 1–3.5)

eBay pide iniciar sesión para ver las **vendidas**, y al navegador controlado por un programa (Playwright) le pone captcha.
Por eso la lectura semanal la hace una **extensión** en tu Edge o Chrome normal: usa tu sesión de eBay tal cual,
sin controlar el navegador desde fuera y sin saltarse nada.

## Cómo cuida la cuenta y las búsquedas

- Corre **una vez por semana** (día y hora que elijas). Si la PC estaba apagada, corre la siguiente vez que abras el navegador.
- Nunca dos corridas en menos de 20 horas.
- **60 cartas por semana** de inicio (se puede subir hasta 600, pero más búsquedas = más riesgo), una búsqueda cada **15 a 25 segundos** (unos 20 minutos en total).
- Solo busca cartas que alguien abrió y no tienen ventas recientes (la misma fila de TCG Hits de siempre).
- Si eBay pide captcha o iniciar sesión, **se detiene y se apaga sola** (ícono con "!"). Tú la vuelves a encender cuando quieras.
- Abre su propia pestaña de eBay fijada y en segundo plano, y la cierra al terminar.

## Una sola vez

1. Te recomiendo un **perfil de Edge aparte** (Edge › tu foto › Agregar perfil › "MiColector") para no mezclar tu eBay personal.
   En ese perfil entra a ebay.com con la **cuenta de eBay del proyecto** y marca "Stay signed in".
2. Copia la carpeta `tools/ebay-extension` a tu PC (ya está en `Documentos\MiColector-eBay`).
3. En ese perfil abre `edge://extensions` (en Chrome `chrome://extensions`), activa **Modo de desarrollador**,
   toca **Cargar desempaquetada** y elige la carpeta.
4. Toca el ícono de la extensión (fíjalo en la barra con el clip):
   - Pega el **token**: es `EBAY_INGEST_TOKEN` (Vercel › micolector › Settings › Environment Variables).
   - Elige día y hora, marca **Encendida** y toca **Guardar**.
   - Para probar, toca **Correr ahora** y deja el navegador abierto unos 20 minutos.

El navegador tiene que estar abierto (puede estar minimizado) a la hora elegida.

## Si se apaga sola

- "eBay pidió iniciar sesión": entra de nuevo a eBay en ese perfil y vuelve a marcar **Encendida**.
- "eBay pidió verificación": no resuelvas nada desde la extensión; espera unos días y vuelve a encenderla.
  Si pasa seguido, baja las cartas por semana.

## PriceCharting (cartas japonesas)

Desde la versión 1.1, después de eBay la misma corrida abre **pricecharting.com** en una pestaña en segundo plano y lee las
páginas de los sets japoneses de **One Piece, Fusion World y Gundam** (precio sin certificar, en dólares). Pokémon Japón
sigue con TCGplayer; Digimon y Union Arena japoneses no están en PriceCharting.

- **40 sets por semana** de inicio (casilla "Sets de PriceCharting por semana", máximo 300). Hay unos 140 sets, así que todos se
  renuevan cada 3 o 4 semanas; cada set son 1 a 3 páginas, una cada **10 a 20 segundos** (unos 30 minutos en total).
- Una vez por semana revisa las categorías por si salió un set nuevo.
- Si PriceCharting pide verificación (o responde 403/429), **se detiene esa parte** y lo dice en la ventanita. No resuelvas
  nada desde la extensión: abre pricecharting.com tú mismo y vuelve a intentarlo otro día.
- Casilla **PriceCharting (japonesas)** para apagar esa parte, y botón **Solo PriceCharting ahora** para probarla sola.
- Usa el mismo token. Tu moneda en PriceCharting no importa: las páginas vienen en dólares.

En TCG Hits el precio de PriceCharting pasa a ser el **precio principal** de la carta (variante Normal, fuente
`pricecharting`) y se quita su Normal de eBay; las ventas de eBay y los precios PSA siguen en sus cuadros. Solo se empata lo
seguro: mismo número, misma versión (normal o una sola alterna) y mismo set; lo demás se salta. La ficha liga a la carta en
PriceCharting, como piden sus términos.

**Riesgo aceptado por Ogar (5 dic 2026):** el robots.txt de PriceCharting permite leer estas páginas, pero sus términos dicen
que una app que usan otros no puede mostrar sus precios sin permiso escrito. Si lo piden, se apaga la casilla y se borra con
`delete from prices_current where source = 'pricecharting'` (y lo mismo en `price_history`).

## Sets en inglés y lista de espera (7 dic 2026)

- Los sets en inglés (Pokémon, One Piece, Magic…) se leen **solo para aprender qué carta de PriceCharting es cuál**: por eso
  salen "0 con precio" (el precio suelto inglés sigue de TCGplayer). Sin ese empate no se puede leer el PSA 10 / PSA 9 de
  esas cartas. Se vuelven a leer cada **90 días** (antes 30); los japoneses con precio suelto, cada 6.
- `/pc/queue` pone primero los sets que traen cartas pedidas (portafolios o fichas abiertas) que aún no tienen su carta de
  PriceCharting, y manda `info` por set: juego, idioma, si toma precio suelto y por qué toca (demanda / nuevo / refresco /
  reintento). `/pc/cards/queue` manda también set, juego y `why` (portafolio / abierta / popularidad).
- `/ebay/queue` manda también `name`, `number` y `set_name` de cada carta, para el registro.
- `POST /espera` (`{ token }`, solo lee) da la pestaña "Lista de espera" de la extensión 3.3: cartas pedidas bajo demanda con lo
  que les falta en eBay y en PriceCharting, y cuántas cosas siguen en cada fila.
