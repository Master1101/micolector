// Manda por correo las alertas de precio que se cumplieron. Uso: npm run avisos -w api
// Lo corre la sincronización semanal y el flujo diario "Avisos de alertas". Sin RESEND_API_KEY no hace nada.
import { pool } from "../db.js";
import { migrate } from "../migrate.js";
import { emailTriggeredAlerts } from "../alerts.js";
import { emailEnabled } from "../email.js";

if (!emailEnabled()) {
  console.log("Sin RESEND_API_KEY: no se mandan avisos por correo.");
} else {
  await migrate();
  const r = await emailTriggeredAlerts();
  console.log(`Avisos por correo: ${r.sent} correos (${r.pending} alertas cumplidas sin avisar).`);
}
await pool.end();
