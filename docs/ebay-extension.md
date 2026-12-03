# Ventas de eBay con la extensión (PC de Ogar)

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
   - Pega el **token**: es `EBAY_INGEST_TOKEN` (Vercel › micolector › Settings › Environment Variables).
   - Elige día y hora, marca **Encendida** y toca **Guardar**.
   - Para probar, toca **Correr ahora** y deja el navegador abierto unos 20 minutos.

El navegador tiene que estar abierto (puede estar minimizado) a la hora elegida.

## Si se apaga sola

- "eBay pidió iniciar sesión": entra de nuevo a eBay en ese perfil y vuelve a marcar **Encendida**.
- "eBay pidió verificación": no resuelvas nada desde la extensión; espera unos días y vuelve a encenderla.
  Si pasa seguido, baja las cartas por semana.
