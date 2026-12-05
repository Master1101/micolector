// Actualiza solo los tipos de cambio (lo usa "Publicar en Vercel"; el sync semanal también lo hace).
import { refreshFx } from "./explore-stats.js";
import { pool } from "../db.js";

const mxn = await refreshFx();
const { rows } = await pool.query<{ n: number }>("select count(*)::int as n from fx_rates");
console.log(`tipos de cambio: ${rows[0].n} monedas, MXN=${mxn ?? "sin cambio"}`);
await pool.end();
