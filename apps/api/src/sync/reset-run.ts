// Genera el link para restablecer la contraseña de una cuenta. Uso: npm run restablecer -w api -- correo@ejemplo.com
// Lo corre el flujo "Restablecer contraseña" de GitHub Actions; el link queda en el resumen de la ejecución.
import { appendFileSync } from "node:fs";
import { pool } from "../db.js";
import { migrate } from "../migrate.js";
import { createResetToken } from "../auth.js";

const email = process.argv[2] ?? "";
const base = process.env.SITE_URL ?? "https://micolector.ogcmaster11.workers.dev";
await migrate();
const token = await createResetToken(email);
let out: string;
if (!token) {
  out = `No hay ninguna cuenta con el correo ${email}. Revisa que esté bien escrito.`;
  process.exitCode = 1;
} else {
  if (process.env.GITHUB_ACTIONS) console.log(`::add-mask::${token}`);
  const link = `${base}/restablecer?token=${token}`;
  out = [
    `## Link para restablecer la contraseña de ${email}`,
    "",
    link,
    "",
    "Mándalo desde tu correo a esa misma dirección. Sirve una sola vez y vence en 24 horas.",
  ].join("\n");
  if (!process.env.GITHUB_STEP_SUMMARY) console.log(out);
}
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, out + "\n");
else if (!token) console.log(out);
await pool.end();
