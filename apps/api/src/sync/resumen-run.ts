// Imprime el resumen de visitas y cuentas de la última semana (lo usa la sincronización semanal). Uso: npm run resumen
import { appendFileSync } from "node:fs";
import { pool } from "../db.js";
import { migrate } from "../migrate.js";
import { viewSummary } from "../analytics.js";
import { pendingSupport } from "../support.js";
import { errorSummary } from "../errors.js";

await migrate();
const s = await viewSummary(7);
const msgs = await pendingSupport();
const errs = await errorSummary(7);
const cell = (v: string) => v.replace(/\s+/g, " ").replace(/\|/g, "/").slice(0, 300);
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
  "",
  `## Mensajes de Ayuda sin responder: ${msgs.length}`,
  ...(msgs.length ? [
    "",
    "Respóndelos desde tu correo; luego márcalos en Neon: update support_messages set status = 'respondido' where id = N;",
    "",
    "| # | Fecha | Correo | Tema | Mensaje |",
    "| ---: | :--- | :--- | :--- | :--- |",
    ...msgs.map((m) => `| ${m.id} | ${m.created} | ${cell(m.email)} | ${m.topic} | ${cell(m.message)} |`),
  ] : []),
  "",
  `## Errores de la semana: ${errs.length ? errs.reduce((a, e) => a + e.count, 0) + " en " + errs.length + " tipos" : "ninguno 🎉"}`,
  ...(errs.length ? [
    "",
    "Los de la API (servidor) importan más. \"Nuevo\" = apareció esta semana. Pásale esta tabla a Claude para arreglarlos.",
    "",
    "| # | Dónde | Veces | Última vez | Nuevo | Página o ruta | Mensaje |",
    "| ---: | :--- | ---: | :--- | :--- | :--- | :--- |",
    ...errs.map((e) => `| ${e.id} | ${e.source} | ${e.count} | ${e.last_seen} | ${e.nuevo ? "sí" : ""} | ${cell(e.route ?? "")} | ${cell(e.message)} |`),
  ] : []),
];
console.log(lines.join("\n"));
// En GitHub Actions queda como resumen visible de la ejecución.
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
await pool.end();
