# Beta 1: qué está listo y qué falta

Actualizado: 3 de diciembre de 2026.

Sitio: https://micolector.vercel.app · Repo: github.com/Master1101/micolector

## Lo que ya funciona

- **Precios** de 20 juegos (TCGCSV), cada lunes 4 a.m. CDMX. Historial semanal, Explorar, páginas de set, filtros y búsqueda.
- **Cuentas**: registro, entrar, salir, cambiar nombre y contraseña, cerrar otras sesiones, borrar la cuenta.
- **Olvidé mi contraseña**: manda el link por correo si Resend está prendido. Si no, el flujo manual de GitHub › Actions › "Restablecer contraseña".
- **Portafolio**: varios portafolios, agregar una o varias cartas, en lote, mover, copiar, quitar, cantidades, PSA, valor y gráfica por semana, sets, CSV.
- **Bienvenida**: una cuenta nueva ve "Primeros pasos" (agregar cartas, poner alertas, ver el valor cada lunes).
- **Alertas de precio**: 1 gratis. Avisan en la app, y por correo si Resend está prendido.
- **eBay**: extensión semanal (docs/ebay-extension.md).
- **Escaneo** en la web: una carta o un lote por foto (ver abajo).
- **Planes** en /planes ("Muy pronto" hasta tener cobro). **Ayuda** con formulario. **Privacidad y términos** (docs/legal.md).
- **SEO**: título propio por carta y set, sitemap.xml, robots.txt, metas para compartir links.
- **Web instalable** (PWA) en Android y iPhone.
- **Analítica anónima** y **resumen semanal** (visitas, cuentas nuevas, mensajes de Ayuda y errores) en GitHub › Actions › "Sincronización semanal".

## Cómo sabemos que no se rompe

- **CI en cada PR y en main** (GitHub › Actions › CI):
  - Pruebas de la API contra Postgres real: cuentas, portafolio, alertas, correos, SEO, eBay y errores.
  - Revisión de tipos de la API y de la app.
  - **Prueba e2e en navegador** (`e2e/flujos.test.mjs`). Arma la web y recorre esto: crear cuenta, buscar, agregar, alerta, CSV, otro portafolio, mover, quitar, salir y volver a entrar, olvidé mi contraseña y páginas públicas. Falla si una pantalla truena o la API da error 500. Si falla, deja capturas en el artefacto `e2e-fallas`.
- **Publicar en Vercel** (en cada merge): respalda cuentas y portafolios, aplica migraciones, despliega y revisa el sitio en vivo.
- **Monitoreo de errores propio** (sin cuentas extra):
  - Guarda los errores del servidor (500) y de la web (pantallas que truenan) en la tabla `app_errors`, agrupados y sin datos personales.
  - Si una pantalla truena, el usuario ve "Algo salió mal · Reintentar" en vez de una página en blanco.
  - Los ves cada lunes en el resumen semanal. Si pones `ADMIN_EMAIL` (paso 2), también te llega un correo diario cuando hubo errores.
  - Para verlos al momento en Neon: `select source, count, last_seen, route, message from app_errors order by last_seen desc limit 20;`

## Escaneo de cartas (3 dic)

En /escanear tomas o eliges una foto de **una carta o de un lote** (hasta ~12 en filas). Todo es gratis y sin cuentas.

- **Lector nuevo**: PaddleOCR (PP-OCRv4) en el navegador con onnxruntime-web, en vez de Tesseract. Tesseract no leía los títulos con contorno de las cartas; PaddleOCR sí, y además dice dónde está cada línea. Los modelos (~16 MB) bajan de jsDelivr la primera vez y quedan en caché. La foto no se sube.
- **Cada título es una carta**: se buscan los nombres (no el texto de reglas) y el código impreso más cercano (FB03-132, BT30-094…). Si el título no se lee pero el código sí, la carta sale por código. Lo que no se parece a ningún nombre (post-its, la mesa, logos "DRAGON BALL") se ignora.
- **Búsqueda tolerante**: la API arma en memoria un índice de los ~134 mil nombres de carta (todas las de la base) que perdona las confusiones típicas del OCR ("Doburo" → Dabura, "Gohon" → Gohan). Primer escaneo de cada instancia de Vercel tarda ~2-4 s en armarlo; luego ~0.5 s por foto.
- **Versión correcta**: entre versiones con el mismo nombre, primero el juego de la foto y la versión normal; luego el celular compara el color del arte de tu foto con la imagen de cada versión (pasa por /api/img) y reordena. Tú confirmas: cada carta trae "¿No es esta? Ver más" con fotos de las otras versiones.
- **Agregar**: palomeas, ajustas cantidad y "Agregar N cartas al portafolio" (pide cuenta).

**Prueba con tus 12 fotos** (Fusion World y Masters, sueltas en toploader y 3 lotes; 47 cartas, contra una copia de la base real de 400 mil productos):

| | Resultado |
|---|---|
| Cartas con nombre legible bien identificadas (nombre correcto en 1er lugar) | 44 de 45 |
| Cartas sueltas con la versión exacta (por código) | 8 de 8 |
| Post-it y otras cosas tomadas por carta | 0 |
| Cartas que no salieron | 3 (nombre tapado por reflejo o sin título visible) |
| Desempate por imagen entre versiones (4 sueltas, con imágenes oficiales) | 3 de 4; en el Goku de juez eligió la normal, que tiene el mismo arte |
| Tiempo en compu (Chromium) | ~2 s una carta, ~4.5 s un lote de 12 (en celular, 2-3 veces más) |

Qué revisar tú en vivo: abre /escanear en el celular, prueba una carta suelta y una foto de lote. La primera vez baja el lector (verás el %). Si una versión sale mal, "¿No es esta?" debe traer la correcta.

Límites conocidos: cartas japonesas (el modelo lee kanji pero los nombres de la base están en inglés), fotos muy de lado o con reflejo encima del nombre. Pruebas en `apps/api/test/scan.test.ts` con las líneas que salieron de tus fotos.

### Pulido con tus 10 fotos nuevas (5 dic)

One Piece en mica y en carpeta, Pokémon en inglés, español y japonés, Fusion World en PSA y en carpeta. Probado contra una copia local de la base (398 mil productos).

- **PSA**: la etiqueta ya no sale como otra carta. Su código (#FB02-139) y su versión ("SUPER ALT ART") eligen la versión exacta, y la carta sale con **PSA 10**; al agregarla se guarda como PSA 10 en el portafolio.
- **Pokémon (nombre arriba, número abajo)**: el número de abajo ya confirma el nombre aunque estén lejos (Lugia 149/147). Las promos con número suelto también ("052" del Mewtwo SVP, "174" del Eevee ex). Nunca se pega el número de la carta de al lado: solo si es de una carta con el mismo nombre.
- **Códigos mal leídos**: "120098/09658" → 098/096, "3156/128" → 156/128, "PST24-0045" (con la rareza pegada) → ST24-004.
- **Japonesas**: el nombre en japonés todavía no se lee, pero si el número sí, la carta sale por número y primero las versiones japonesas (Raikou 015/076, Ninetales V 098/096). Con texto en inglés alrededor, primero las versiones en inglés.
- **Menos basura**: "STRIKE" (atributo de One Piece) ya no sale como la carta Striker, ni el ataque "Tipo Cristal" como la carta Fire Crystal.
- **"¿No es esta?"**: un nombre con muchas impresiones ya no llena la lista; "MVenusaur" ahora ofrece también M Venusaur EX.

| Foto | Antes | Ahora |
|---|---|---|
| Vegito en PSA | 3 cartas (etiqueta + carta + código) | 1 carta, versión exacta, PSA 10 |
| Lugia en español | Lugia sin versión + "Fire Crystal" + carta repetida por el número | 1 carta, Lugia 149/147 |
| Luffy promo en mica | Luffy + "Striker" | Luffy promo exacta |
| Law & Bepo / Mr.2 en mica | Law sin código | las 2 con código |
| Carpeta Pokémon (8) | 3 nombres, ninguna versión exacta, japonesas 0 | Salamence ex y Eevee ex exactas, Raikou y Ninetales V por número, Venusaur con opciones |
| Mewtwo promo | Mewtwo de otro set | Mewtwo SVP 052 |
| Lote One Piece (8), carpeta DBS, Shin, Nami | igual de bien (7, 5, 2, 1) | igual |

Lo que sigue sin salir: títulos dorados o con reflejo (Nico Robin), fotos borrosas de carpeta (Vegito e Instant Kamehameha de arriba), y los nombres en japonés cuando el número no se ve (Cinccino, Charizard radiante). Leer la foto a más resolución lee un poco más en carpetas, pero tarda 2-3 veces más y empeora otras; se quedó igual.

### Japonés y códigos chiquitos (5 dic, tarde)

- **Cartas japonesas por nombre**: si la foto trae japonés, esas líneas se releen con un segundo lector (PP-OCRv5, ~16 MB, se baja solo la primera vez que escaneas algo en japonés) y el nombre del Pokémon se pasa a inglés, que es como está en la base: キュウコンV → Ninetales V, かがやくリザードン → Radiant Charizard, マリィのモルペコ → Marnie's Morpeko.
- **Códigos que no se alcanzaban a leer**: a cada carta que salió sin código se le lee de cerca la zona del código, con la foto a más resolución, en segundo plano (las cartas ya se ven mientras). Solo se usa si el código es de una carta con el mismo nombre.
- En tu carpeta de Pokémon: de 7 cartas con nombre o número visible, 7 salen y 6 en su versión exacta (antes 3 con nombre y ninguna japonesa por nombre). Nami ahora sale con su código OP11-041.
- Sigue igual: el título dorado de Nico Robin y las cartas borrosas de carpeta: ni ampliando ni con más contraste se leen. Para esas, búscalas a mano abajo.

## Pulido visual y accesibilidad (3 dic)

Revisado en celular (390 px), tablet (820 px) y escritorio con datos reales, axe-core y Lighthouse.

- **Accesibilidad**: chips, pestañas, moneda y casillas dicen si están activos (aria-pressed/selected/checked), campos con etiqueta, ligas subrayadas dentro de texto, foto de carta con texto alternativo, HTML en `es-MX`. Lighthouse local: Accesibilidad 100, Buenas prácticas 100, SEO 100 (PR 47).
- **Celular**: botón "‹ Inicio" arriba cuando abres una carta, set o Ayuda desde un link compartido; en la ficha de carta el precio va antes del cuadro PSA (PR 47).
- **Errores**: carta o set que no existe dice "no existe"; si falla la red, "Reintentar". Lo mismo en Buscar si no cargan los juegos (PR 47 y 50).
- **Carga**: esqueletos en Explorar, carta y set en vez del circulito; el menú ya no muestra "Entrar" un instante a quien tiene sesión (PR 48).
- **Pestañas del navegador**: cada página tiene su título, p. ej. "Charizard · Base Set · MiColector" (PR 49).
- **Búsqueda sin resultados**: sugiere qué probar y ofrece "Quitar filtros" (PR 49).
- **Rendimiento**: conexión adelantada al servidor de fotos de TCGplayer (PR 48). El JS de la web pesa ~370 KB comprimido, casi todo de Expo Router, React Native Web y React DOM; bajarlo de verdad requiere pasar la web a páginas pre-armadas (export "static"), un cambio grande que conviene después de la beta.

Qué revisar tú en vivo: abre un link de carta en el celular (debe salir "‹ Inicio"), recarga una carta (esqueleto, sin "Entrar" parpadeando si tienes sesión) y mira los títulos de las pestañas.

## Inicio nuevo y celular (4 dic)

- **Inicio (/)**: portada visual con el pulso del mercado (cambio de la semana y gráfica del último mes), una cinta con las cartas que más se movieron, tu colección (o invitación a crear cuenta), termómetro por juego (Semana/Mes, gratis), las que más suben y bajan, podio de las más caras y sets recién salidos. Solo usa periodos gratis.
- **Explorar** se movió a **/explorar** (acepta `?game=` para abrir un juego). Los links viejos a "/" ahora caen en Inicio.
- **Barra de abajo** (components/bottom-nav.tsx): Inicio, Explorar, Escanear (botón foil al centro), Buscar y Portafolio. Vive en el _layout raíz, así que también se ve en cartas, sets y cuenta; respeta el área segura del iPhone y usa 100dvh para que la barra del navegador no la tape.
- **Cuadrículas**: se calculaban con el ancho de la ventana incluyendo la barra de desplazamiento y la última columna no cabía (una sola columna con medio espacio vacío). Ahora usan `useContentWidth()` (lib/layout.ts) y en pantallas angostas no se muestra barra de desplazamiento.

## Temas de vidrio (5 dic)

- Botón de paleta junto a MXN/USD (arriba en PC, en el encabezado en celular): elige entre **Holo** (el de siempre, sigue siendo el que ve todo mundo al entrar) y seis temas de vidrio: Ember & Slate, Ocean Frost, Soft Bloom, Warm Sunset, Emerald Mist y Liquid Glass (claro).
- Los temas de vidrio siguen el estilo glassmorphism: fondo con manchas de color grandes y difuminadas que flotan despacio, paneles de vidrio blanco translúcido (el color lo da el fondo), botones principales sólidos del color de acento, y menús/ventanas casi opacos con desenfoque. Sin animación si el sistema pide menos movimiento.
- La elección se guarda en el navegador. Código: `apps/app/src/theme.ts` (temas, `ThemeProvider`, `sheetStyle`) y `components/theme-picker.tsx`.

## Lo que te falta a ti, en orden

Cada paso dice cuánto cuesta y cuánto tarda. Los primeros 3 bastan para abrir la beta gratis a amigos. Los demás hacen falta para cobrar y para las tiendas.

### 1. Tus datos en el aviso de privacidad (5 min, gratis)

La ley pide nombre y domicilio del responsable.

1. Abre `apps/app/src/components/legal-info.ts` en GitHub (lápiz para editar).
2. Llena tu nombre completo, tu domicilio (puede ser fiscal) y un correo público.
3. "Commit changes" a main. Se publica solo.

Si prefieres, pásame los datos y lo hago yo.

### 2. Correo con Resend (20 min, gratis hasta 3,000 correos al mes)

Sirve para "olvidé mi contraseña", los avisos de alertas, los mensajes de Ayuda y el aviso diario de errores.

1. Compra un dominio (paso 3). Sin dominio propio, Resend solo entrega a tu propio correo.
2. Crea tu cuenta en https://resend.com › Domains › Add Domain. Copia los registros DNS que te da en tu proveedor del dominio y espera a que diga "Verified".
3. En Resend › API Keys › Create, con permiso "Sending access". Cópiala.
4. En Vercel › micolector › Settings › Environment Variables (Production), agrega:
   - `RESEND_API_KEY` = la key
   - `EMAIL_FROM` = `MiColector <avisos@tudominio.com>`
   - `SUPPORT_TO` = tu correo, para los mensajes de Ayuda
   - `ADMIN_EMAIL` = tu correo, para el aviso diario de errores
   - `CRON_SECRET` = cualquier texto largo al azar (protege el cron diario)
   - `SITE_URL` = `https://tudominio.com`, cuando ya tengas el dominio
5. GitHub › Actions › "Publicar en Vercel" › Run workflow, para que tome las variables.

Detalle: docs/correo.md.

### 3. Dominio propio (10 min, unos $200 a $400 MXN al año)

1. Cómpralo, por ejemplo en Cloudflare, Namecheap o Porkbun. Un .com o .mx.
2. En Vercel › micolector › Settings › Domains › Add, escribe el dominio y sigue sus instrucciones de DNS.
3. Avísame y cambio las ligas fijas (`micolector.vercel.app` en el sitemap, robots.txt, los correos y la revisión de "Publicar en Vercel").
4. Opcional: en Google Search Console agrega el dominio y envía `https://tudominio.com/sitemap.xml`.

### 4. Hosting para cobrar: Vercel Pro (5 min, US$20 al mes)

Según las reglas de uso de Vercel, el plan Hobby (gratis) es para uso personal y no comercial. En cuanto cobres la suscripción, pásate a Pro.

- Pro cuesta US$20 al mes por un asiento e incluye US$20 de uso.
- En Vercel › Settings › Billing › Upgrade to Pro.
- No hay que cambiar nada del código.

Alternativa más barata si un día hace falta: Cloudflare Pages + Workers. Es trabajo de unos días, me avisas.

### 5. Base de datos: Neon de pago (5 min, pago por uso)

El plan gratis tiene 1 GB por proyecto. El historial crece unos 60 MB por semana, así que alcanza para unas 10 semanas desde el 2 de diciembre, o sea hasta mediados de febrero de 2027.

1. Neon › Billing › cambia a **Launch**. No tiene mínimo mensual: unos US$0.35 por GB al mes y US$0.106 por hora de cómputo.
2. Con ~1.5 GB y poco tráfico serían unos US$5 a US$15 al mes.
3. Pon un límite de gasto en Neon › Billing si quieres dormir tranquilo.

Revisa el tamaño en Neon › Monitoring. Si quieres gastar menos, puedo hacer que el historial viejo se guarde por mes en vez de por semana.

### 6. Cobro de la suscripción: elige proveedor (meta 7)

Ya están listos /planes ($99 al mes, $990 al año, IVA incluido) y las reglas que el cobro debe cumplir (docs/legal.md). Falta elegir la cuenta de pagos y que yo la conecte.

| Proveedor | Tarjeta con cobro automático | OXXO | SPEI | Nota |
| :--- | :--- | :--- | :--- | :--- |
| **Stripe México** | Sí (Billing) | Sí, pero solo pago único: no se renueva solo | Sí (transferencia bancaria) | La mejor API y el mejor portal de cliente. **Recomendado.** |
| Mercado Pago | Sí (suscripciones) | Sí, pago único | Sí | Mucha gente ya tiene cuenta. API menos cómoda. |
| Conekta | Sí | Sí | Sí | Mexicano, buen soporte de OXXO y SPEI. |

En todos, OXXO y SPEI quedan como "paga un mes o un año" sin renovación automática. Así ya lo dicen los términos.

Qué haces tú:

1. Crea la cuenta (Stripe: https://dashboard.stripe.com/register, país México). Pide tu RFC y una cuenta bancaria a tu nombre.
2. Activa en Settings › Payment methods: Tarjeta, OXXO y Transferencia bancaria (SPEI).
3. Crea las llaves en Developers › API keys. Ponlas tú en Vercel como `STRIPE_SECRET_KEY` y `STRIPE_WEBHOOK_SECRET`. No me las pases por chat.
4. Avísame y conecto el cobro: checkout, webhook que cambia `users.plan`, botón de cancelar en Mi cuenta y aviso 5 días antes de renovar.

Antes de cobrar, revisa el paso 8 con un abogado.

### 7. App en las tiendas (meta 9)

- **Expo** (gratis): crea una cuenta en https://expo.dev. Con ella armo las apps de Android e iOS con EAS.
- **Google Play**: US$25 una sola vez. Sigue https://play.google.com/console y verifica tu identidad (puede tardar días).
- **Apple Developer**: US$99 al año. Sigue https://developer.apple.com/programs/enroll/. También pide verificación.
- Las tiendas cobran 15% de las suscripciones hechas dentro de la app. Lo normal es cobrar dentro de la app con RevenueCat, o solo mostrar los precios y cobrar en la web, según lo que permita cada tienda en México. Lo decidimos cuando lleguemos.
- Mientras tanto, la web instalable (PWA) ya sirve como app.
- Más detalle: docs/celular.md y la sección de tiendas de docs/legal.md.

### 8. Revisión de un abogado (antes de cobrar)

Llévale docs/legal.md: tiene 7 puntos concretos (persona física o RFC, registro del contrato de adhesión en Profeco, derecho de revocación, datos en EE. UU., edad mínima, uso de precios e imágenes, facturación CFDI).

### 9. Opcionales

- **eBay**: prueba la extensión (docs/ebay-extension.md).
- **Entrar con Google o Apple**: necesita un proyecto de Google Cloud a tu nombre y la cuenta de Apple Developer.
- **Respaldo extra**: cada publicación deja `respaldo-<commit>` en GitHub › Actions (90 días). Neon también guarda historial de la base (restauración a un punto en el tiempo, más días en plan de pago).

## Para abrir la beta

Cuando tengas los pasos 1 a 3:

1. Revisa en vivo, en tu celular y en tu compu: crear cuenta, agregar cartas, una alerta y "olvidé mi contraseña" con tu correo.
2. Comparte el link con 10 a 20 coleccionistas.
3. El lunes siguiente mira el resumen semanal (visitas, cuentas, mensajes y errores) y pásame lo raro.
