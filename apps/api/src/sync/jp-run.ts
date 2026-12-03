// Uso: npm run jp -w api [-- --max-series 3]. Corre después del sync semanal de TCGCSV.
import { parseArgs } from "node:util";
import { pool } from "../db.js";
import { migrate } from "../migrate.js";
import { syncOnePieceJapan } from "./jp-onepiece.js";

const { values } = parseArgs({ options: { "max-series": { type: "string" } } });

async function main() {
  await migrate();
  const run = await pool.query<{ id: string }>("insert into sync_runs (source) values ('onepiece-jp') returning id");
  try {
    const stats = await syncOnePieceJapan({ maxSeries: values["max-series"] ? Number(values["max-series"]) : undefined });
    await pool.query("update sync_runs set finished_at = now(), status = $2, stats = $3 where id = $1",
      [run.rows[0].id, stats.blocked ? "blocked" : "ok", JSON.stringify(stats)]);
    console.log("One Piece (Japón):", stats);
  } catch (e) {
    await pool.query("update sync_runs set finished_at = now(), status = 'error', error = $2 where id = $1", [run.rows[0].id, (e as Error).message]);
    throw e;
  }
}

main().then(() => pool.end(), (e) => { console.error(e); process.exit(1); });
