# Alertas de precio y avisos

- Alertas: plan gratis 1, plan Coleccionista 10 (`ALERT_LIMITS` en `apps/api/src/alerts.ts`). Se cumplen contra el precio actual (`checkAlerts`).
- Campanita (menú de arriba y encabezado del celular): alertas cumplidas sin ver. Página `/alertas`: lista + "Avisos en este dispositivo".

## Web (Windows, Mac, Android, iPhone con la web en inicio)
- Web Push con llaves VAPID. Si no hay `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` en Vercel, se crean solas la primera vez y quedan en la tabla `app_keys` (no hay que configurar nada). Si algún día se cambian, los dispositivos se vuelven a suscribir solos al abrir la app.
- Suscripciones en `push_subscriptions` (idioma y moneda del dispositivo). Solo se aceptan servicios push conocidos (FCM, Mozilla, Windows, Apple).
- Quién manda: el servidor Oracle, diario a las 15:00 UTC (9 am CDMX), con `npm run diario -w api` (también `npm run avisos -w api` a mano). Cada alerta se avisa una sola vez (`price_alerts.pushed_at`).
- `public/sw.js` muestra el aviso y al tocarlo abre la carta.
- iPhone/iPad: solo con la web agregada a la pantalla de inicio (iOS 16.4+).

## App del celular (APK / iOS)
- Sin cuenta de Firebase ni Apple de paga no hay push del servidor: la app revisa `/alerts` al abrir y en segundo plano (expo-background-task, ~1 h, cuando el sistema deja) y muestra avisos locales (expo-notifications, `lib/notify.native.ts`).
- Para push real más adelante: Firebase (Android) + Apple Developer (iOS) y cambiar `notify.native.ts` a tokens de push.
