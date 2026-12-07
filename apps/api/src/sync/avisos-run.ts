// Avisa las alertas de precio que se cumplieron: push a los dispositivos con avisos prendidos y correo si hay Resend.
// Uso: npm run avisos -w api. El cron diario de Vercel (/api/cron/avisos) hace lo mismo.
import { pool } from "../db.js";
import { migrate } from "../migrate.js";
import { emailTriggeredAlerts } from "../alerts.js";
import { emailEnabled } from "../email.js";
import { pushTriggeredAlerts } from "../push.js";

await migrate();
const p = await pushTriggeredAlerts(500);
console.log(`Avisos push: ${p.sent} avisos a ${p.users} personas (${p.pending} alertas cumplidas sin avisar).`);
if (!emailEnabled()) {
  console.log("Sin RESEND_API_KEY: no se mandan avisos por correo.");
} else {
  const r = await emailTriggeredAlerts();
  console.log(`Avisos por correo: ${r.sent} correos (${r.pending} alertas cumplidas sin avisar).`);
}
await pool.end();
