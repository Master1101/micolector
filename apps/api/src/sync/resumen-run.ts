// Imprime el resumen de visitas y cuentas de la última semana (lo usa la sincronización semanal). Uso: npm run resumen
import { appendFileSync } from "node:fs";
import { pool } from "../db.js";
import { migrate } from "../migrate.js";
import { viewSummary } from "../analytics.js";

await migrate();
const s = await viewSummary(7);
const total = s.routes.reduce((a, r) => a + r.views, 0);
const lines = [
  `## Visitas de los últimos ${s.days} días: ${total.toLocaleString("es-MX")}`,
  "",
  `Cuentas: ${s.users.total} en total, ${s.users.new} nuevas esta semana.`,
  "",
  "| Página | Visitas |",
  "| :--- | ---: |",
  ...s.routes.map((r) => `| ${r.route} | ${r.views} |`),
  "",
  "| Día | Visitas |",
  "| :--- | ---: |",
  ...s.daily.map((d) => `| ${d.day} | ${d.views} |`),
];
console.log(lines.join("\n"));
// En GitHub Actions queda como resumen visible de la ejecución.
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
await pool.end();
