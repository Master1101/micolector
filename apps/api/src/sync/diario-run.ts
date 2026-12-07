// Trabajo diario en el servidor Oracle (servidor/actualizar-precios.sh diario, 9 a.m. CDMX). Uso: npm run diario -w api
// Lo que la extensión de eBay/PriceCharting sube durante la semana entra por el Worker, que no puede rearmar las listas
// (10 ms de CPU por visita): aquí, con Node y sin ese límite, se revisa, se recalcula Explorar y se avisan las alertas.
import { pool } from "../db.js";
import { migrate } from "../migrate.js";
import { emailTriggeredAlerts } from "../alerts.js";
import { emailEnabled } from "../email.js";
import { pushTriggeredAlerts } from "../push.js";
import { recheckPcNormals } from "../pricecharting.js";
import { recheckJapanese, recheckSaved } from "./ebay-queue.js";
import { refreshExploreStats } from "./explore-stats.js";
import { warmCache } from "./warm.js";

const step = async (name: string, f: () => Promise<unknown>) => {
  try {
    console.log(`${name}:`, await f());
  } catch (e) {
    // Un paso que falla no detiene a los demás.
    console.error(`${name}: falló`, (e as Error).message);
    process.exitCode = 1;
  }
};

await migrate();
// 1) Lo que llegó de eBay y PriceCharting, con los filtros de hoy (alternas/premios en japonesas).
await step("ventas de eBay revisadas", recheckSaved);
await step("precios japoneses revisados", recheckJapanese);
await step("precios de PriceCharting revisados", recheckPcNormals);
// 2) Estadísticas de Explorar, tipos de cambio y respuestas guardadas: así los precios nuevos salen en listas y sets.
await step("Explorar", async () => { await refreshExploreStats(); return "listo"; });
await step("respuestas guardadas", warmCache);
// 3) Alertas de precio cumplidas (antes lo hacía el cron del Worker, que se pasaba del límite de CPU).
await step("avisos push", async () => {
  const p = await pushTriggeredAlerts(500);
  return `${p.sent} avisos a ${p.users} personas (${p.pending} alertas cumplidas sin avisar)`;
});
await step("avisos por correo", async () => {
  if (!emailEnabled()) return "sin RESEND_API_KEY, no se mandan";
  const r = await emailTriggeredAlerts();
  return `${r.sent} correos (${r.pending} alertas cumplidas sin avisar)`;
});
await pool.end();
