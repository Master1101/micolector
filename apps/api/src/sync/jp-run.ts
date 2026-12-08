// Uso: npm run jp -w api [-- --max-series 3] [--only onepiece,digimon,dbfw,unionarena,gundam,kayou].
// Corre después del sync semanal de TCGCSV: One Piece y los demás juegos japoneses con lista oficial.
import { parseArgs } from "node:util";
import { pool } from "../db.js";
import { migrate } from "../migrate.js";
import { BANDAI, syncBandaiJapan } from "./jp-bandai.js";
import { syncOnePieceJapan } from "./jp-onepiece.js";
import { syncKayou } from "./kayou.js";

const { values } = parseArgs({ options: { "max-series": { type: "string" }, only: { type: "string" } } });

async function main() {
  await migrate();
  const run = await pool.query<{ id: string }>("insert into sync_runs (source) values ('official-jp') returning id");
  try {
    const maxSeries = values["max-series"] ? Number(values["max-series"]) : undefined;
    const only = values.only?.split(",");
    const all: Record<string, unknown>[] = [];
    if (!only || only.includes("onepiece")) {
      const st = await syncOnePieceJapan({ maxSeries });
      console.log("One Piece (Japón):", st);
      all.push({ game: "onepiece", ...st });
    }
    for (const src of BANDAI) {
      if (only && !only.includes(src.key)) continue;
      // Un juego que falla no detiene a los demás.
      try {
        const st = await syncBandaiJapan(src, { maxSeries });
        console.log(`${src.name}:`, st);
        all.push(st);
      } catch (e) {
        console.error(`${src.name}: falló`, (e as Error).message);
        all.push({ game: src.key, error: (e as Error).message });
      }
    }
    if (!only || only.includes("kayou")) {
      try {
        const st = await syncKayou({ maxSeries });
        console.log("Kayou (inglés):", st);
        all.push(st);
      } catch (e) {
        console.error("Kayou: falló", (e as Error).message);
        all.push({ game: "kayou", error: (e as Error).message });
      }
    }
    const blocked = all.some((x) => x.blocked);
    await pool.query("update sync_runs set finished_at = now(), status = $2, stats = $3 where id = $1",
      [run.rows[0].id, blocked ? "blocked" : "ok", JSON.stringify(all)]);
  } catch (e) {
    await pool.query("update sync_runs set finished_at = now(), status = 'error', error = $2 where id = $1", [run.rows[0].id, (e as Error).message]);
    throw e;
  }
}

main().then(() => pool.end(), (e) => { console.error(e); process.exit(1); });
