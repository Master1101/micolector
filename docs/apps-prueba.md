# Apps de prueba en tu celular (Android e iPhone)

Son versiones **solo para probar**: no están en Play Store ni App Store. Usan la misma API y datos que la web
(https://micolector.vercel.app/api), así que tu cuenta y tu portafolio son los mismos.

## Cómo se arman

GitHub las arma solo con el flujo **Apps de prueba (Android e iOS)** (`.github/workflows/apps-prueba.yml`):
Actions → *Apps de prueba* → *Run workflow*. Tarda ~20 min (Android) y ~40 min (iOS). Al terminar, en la corrida,
abajo en **Artifacts**, quedan:

- `TCGHits-android-apk` → el APK para Android.
- `TCGHits-ios-ipa` → el .ipa **sin firmar** para iPhone.
- `prueba-android` / `prueba-ios` → capturas de la app abierta en emulador/simulador y errores.

No necesita cuenta de Expo ni de Apple. Ojo: los minutos de Mac cuentan 10x en el plan gratis de GitHub
(2,000 min/mes → ~5-6 corridas de iOS al mes). Para armar solo Android, quita la palomita "Armar también iOS".

## Android (5 minutos)

1. Pasa `TCGHits-prueba.apk` al celular (desde el chat, Drive, cable o WhatsApp a ti mismo).
2. Ábrelo. Android pide permiso para "instalar apps de origen desconocido" para esa app (Archivos/Chrome): actívalo.
3. Si sale Play Protect ("app no reconocida"), toca **Más detalles → Instalar de todos modos**.
4. Para actualizar a una versión nueva, instala el APK nuevo encima (no hace falta borrar la anterior).

## iPhone (gratis, desde tu PC con Windows)

Apple no deja instalar apps fuera de la App Store sin firmarlas. Gratis se firma con tu Apple ID usando
**Sideloadly**; dura **7 días** y luego se vuelve a firmar igual.

1. En la PC instala **iTunes** e **iCloud** descargados de la página de Apple (no los de Microsoft Store; Sideloadly lo pide así).
2. Instala Sideloadly de https://sideloadly.io.
3. Conecta el iPhone con cable, desbloquéalo y toca **Confiar** en esta computadora.
4. Abre Sideloadly, arrastra `TCGHits-prueba.ipa`, escribe tu Apple ID y dale **Start**. Pide tu contraseña de Apple
   (y el código de 2 pasos). Si prefieres, usa un Apple ID secundario.
5. En el iPhone:
   - Ajustes → Privacidad y seguridad → **Modo de desarrollador** → activar y reiniciar.
   - Ajustes → General → **VPN y gestión de dispositivos** → tu Apple ID → **Confiar**.
6. Abre TCG Hits. A los 7 días deja de abrir: repite el paso 4 (no se borran tus datos).

Límites del Apple ID gratis: 3 apps instaladas así a la vez y 10 apps nuevas por semana.

**La opción "de verdad" para iPhone** es la cuenta Apple Developer (US$99/año, la necesitas igual para la App Store,
meta 9). Con ella se usa TestFlight: instalas desde un link, sin cable y sin vencer cada 7 días. Cuando la tengas,
se agrega el armado con EAS/TestFlight.

## Qué no hace todavía la app de celular

- **Escanear** cartas, **compartir imagen** de carta y **descargar** el portafolio son solo de la web por ahora.
- Lo demás (Inicio, Explorar, Buscar, sets, ficha de carta, cuenta y portafolio) funciona igual que la web.
