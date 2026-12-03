// Respaldo de cuentas y portafolios en JSON antes de migrar (lo usa el flujo "Publicar en Vercel").
// No guarda contraseñas ni sesiones. Uso: npm run respaldo -w api -- archivo.json
import { writeFile } from "node:fs/promises";
import { pool } from "./db.js";

async function main() {
  const out = process.argv[2] ?? "respaldo.json";
  const has = async (t: string) => (await pool.query("select to_regclass($1) as r", [t])).rows[0].r != null;
  const data: Record<string, unknown[]> = {};
  if (await has("users")) data.users = (await pool.query("select id, email, name, created_at from users order by id")).rows;
  if (await has("portfolios")) data.portfolios = (await pool.query("select * from portfolios order by id")).rows;
  if (await has("portfolio_items")) data.portfolio_items = (await pool.query("select * from portfolio_items order by id")).rows;
  if (await has("price_alerts")) data.price_alerts = (await pool.query("select * from price_alerts order by id")).rows;
  await writeFile(out, JSON.stringify({ at: new Date().toISOString(), ...data }));
  console.log(Object.entries(data).map(([k, v]) => `${k}: ${v.length}`).join(" · "));
}

main()
  .then(() => pool.end())
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
