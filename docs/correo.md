# Correos con Resend

La API manda tres tipos de correo con [Resend](https://resend.com):

- **Olvidé mi contraseña** (`POST /api/auth/forgot`, página `/olvide`): link de un solo uso que vence en 24 h. Máximo 3 por cuenta por hora y 60 en total por hora.
- **Alertas de precio cumplidas** (`GET /api/cron/avisos`, cron diario de Vercel a las 15:00 UTC = 9:00 a.m. CDMX): un correo por persona con sus alertas cumplidas que aún no vio en la app. Cada alerta se avisa una vez. Máximo 20 personas por vuelta.
- **Aviso de mensaje de Ayuda**: llega a `SUPPORT_TO` con "Responder a" la persona que escribió. El mensaje igual queda en la BD y en el resumen semanal.

Sin `RESEND_API_KEY` no sale ningún correo: "Olvidé mi contraseña" pide escribir desde Ayuda y sigue el flujo manual "Restablecer contraseña" de GitHub Actions.

## Variables en Vercel (Settings › Environment Variables, Production)

| Variable | Qué es |
| :--- | :--- |
| `RESEND_API_KEY` | API key de Resend (permiso "Sending access"). Secreta. |
| `EMAIL_FROM` | Remitente de un dominio verificado, p. ej. `MiColector <avisos@tudominio.com>`. |
| `SUPPORT_TO` | Correo donde te llegan los mensajes de Ayuda. |
| `CRON_SECRET` | Opcional. Si la pones, `/api/cron/avisos` solo acepta al cron de Vercel. |

Después de cambiarlas hay que volver a publicar (Actions › Publicar en Vercel › Run workflow) para que la función las lea.

## Dominio

Resend solo manda a cualquier correo desde un dominio verificado (registros DNS que da Resend en Domains › Add Domain). Sin dominio propio, el remitente de prueba `onboarding@resend.dev` solo entrega al correo de la cuenta de Resend.
