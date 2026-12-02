# Probar MiColector en el celular

La app de celular es la misma de la web (Expo). En el teléfono usa la API de producción
(`https://micolector.vercel.app/api`), así que ve los mismos precios y la misma cuenta.

## Rápido, sin instalar nada (Expo Go)

1. Instala **Expo Go** desde la Play Store o la App Store.
2. En una computadora con el repo: `npm install` y luego `npx expo start --tunnel` dentro de `apps/app`.
3. Escanea el código QR con la cámara (iPhone) o con Expo Go (Android).

## App instalable (EAS Build)

Necesita una cuenta gratis de Expo (expo.dev) a nombre del dueño. Con ella:

- Android de prueba (APK): `npx eas build -p android --profile preview` → da un link para instalarla.
- Tiendas: `npx eas build --profile production` y luego `npx eas submit`.
  Requiere Google Play Console (pago único de US$25) y Apple Developer (US$99 al año).

Identificador de la app en ambas tiendas: `mx.micolector.app`.
