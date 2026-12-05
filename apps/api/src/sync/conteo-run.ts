// Cuántas cartas hay en la base, por juego: total, con precio y con precio PSA 10. Solo lectura. Uso: npm run conteo -w api
import { appendFileSync } from "node:fs";
import { pool } from "../db.js";

const { rows } = await pool.query<{ game: string; cards: number; priced: number; psa10: number; sealed: number }>(
  `select g.display_name as game,
          count(*) filter (where p.is_card)::int as cards,
          count(*) filter (where p.is_card and p.main_market is not null)::int as priced,
          count(*) filter (where p.is_card and exists (
            select 1 from prices_current pc where pc.product_id = p.id and pc.sub_type = 'PSA 10'))::int as psa10,
          count(*) filter (where not p.is_card)::int as sealed
   from products p join games g on g.id = p.game_id
   where g.enabled
   group by g.display_name order by cards desc`,
);
const sum = (k: keyof (typeof rows)[number]) => rows.reduce((a, r) => a + (r[k] as number), 0);
const n = (v: number) => v.toLocaleString("es-MX");
const lines = [
  `## Cartas en la base: ${n(sum("cards"))} (${n(sum("priced"))} con precio, ${n(sum("psa10"))} con PSA 10; ${n(sum("sealed"))} productos sellados aparte)`,
  "",
  "| Juego | Cartas | Con precio | PSA 10 | Sellado |",
  "| :--- | ---: | ---: | ---: | ---: |",
  ...rows.map((r) => `| ${r.game} | ${n(r.cards)} | ${n(r.priced)} | ${n(r.psa10)} | ${n(r.sealed)} |`),
];
console.log(lines.join("\n"));
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
await pool.end();
