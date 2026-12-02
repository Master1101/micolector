// Llena el historial de semanas pasadas con el archivo diario de TCGCSV (https://tcgcsv.com/archive/tcgplayer/).
// Uso: npm run backfill -- --weeks 8
// Toma el lunes de cada semana, solo productos que ya existen en la BD y cartas de US$1 o más.
import { execFileSync } from "node:child_process";
import { chmodSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import sevenZip from "7zip-bin";
import { pool } from "../db.js";
import { refreshExploreStats } from "./explore-stats.js";
import { migrate } from "../migrate.js";
import { HISTORY_MIN_MARKET, fillPrevFromHistory, refreshMainPrices } from "./derived.js";
import { weekStart, type TcgcsvPrice } from "./tcgcsv.js";

const ARCHIVE = process.env.TCGCSV_ARCHIVE ?? "https://tcgcsv.com/archive/tcgplayer";

const { values: args } = parseArgs({ options: { weeks: { type: "string", default: "8" } } });

/** Lunes de las N semanas anteriores a la actual, de la más vieja a la más reciente. */
export function pastMondays(today: Date, weeks: number): string[] {
  const current = new Date(weekStart(today) + "T00:00:00Z");
  const out: string[] = [];
  for (let i = weeks; i >= 1; i--) {
    out.push(new Date(current.getTime() - i * 7 * 86400000).toISOString().slice(0, 10));
  }
  return out;
}

async function loadWeek(week: string, games: Set<number>) {
  const res = await fetch(`${ARCHIVE}/prices-${week}.ppmd.7z`, { headers: { "user-agent": "micolector-backfill/0.1" } });
  if (!res.ok) {
    console.warn(`  ${week}: no hay archivo (HTTP ${res.status}), se omite`);
    return 0;
  }
  const dir = mkdtempSync(join(tmpdir(), "tcgcsv-"));
  try {
    const file = join(dir, "prices.7z");
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
    chmodSync(sevenZip.path7za, 0o755); // npm a veces lo instala sin permiso de ejecución
    execFileSync(sevenZip.path7za, ["x", "-y", file, `-o${dir}`], { stdio: "ignore" });

    let inserted = 0;
    const root = join(dir, week);
    for (const cat of readdirSync(root)) {
      if (!games.has(Number(cat))) continue;
      const rows: { product_id: number; sub_type: string; low: number | null; mid: number | null; market: number }[] = [];
      for (const group of readdirSync(join(root, cat))) {
        let body: { results?: TcgcsvPrice[] };
        try {
          body = JSON.parse(readFileSync(join(root, cat, group, "prices"), "utf8"));
        } catch {
          continue;
        }
        for (const p of body.results ?? []) {
          if (p.marketPrice !== null && p.marketPrice >= HISTORY_MIN_MARKET) {
            rows.push({ product_id: p.productId, sub_type: p.subTypeName || "Normal", low: p.lowPrice, mid: p.midPrice, market: p.marketPrice });
          }
        }
      }
      for (let i = 0; i < rows.length; i += 20000) {
        const r = await pool.query(
          `insert into price_history (product_id, sub_type, week, low, mid, market)
           select x.product_id, x.sub_type, $2::date, x.low, x.mid, x.market
           from jsonb_to_recordset($1::jsonb) as x(product_id int, sub_type text, low numeric, mid numeric, market numeric)
           join products p on p.id = x.product_id
           on conflict (product_id, sub_type, source, week) do nothing`,
          [JSON.stringify(rows.slice(i, i + 20000)), week],
        );
        inserted += r.rowCount ?? 0;
      }
    }
    return inserted;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function main() {
  await migrate();
  const games = new Set((await pool.query<{ id: number }>("select id from games where enabled")).rows.map((r) => r.id));
  const weeks = pastMondays(new Date(), Number(args.weeks));
  for (const week of weeks) {
    const n = await loadWeek(week, games);
    console.log(`${week}: ${n} precios agregados al historial`);
  }
  const prev = await fillPrevFromHistory(weekStart(new Date()));
  const main = await refreshMainPrices();
  console.log(`precio anterior desde historial: ${prev}; precios principales actualizados: ${main}`);
  await refreshExploreStats();
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main()
    .then(() => pool.end())
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
