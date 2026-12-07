// Sincronización semanal: TCGCSV -> nuestra BD.
// Uso: npm run sync [-- --games 3,68] [--max-sets 5] [--full]
//   --games     solo esos categoryId (por defecto, los juegos con enabled = true)
//   --max-sets  limita sets por juego (para pruebas rápidas)
//   --full      vuelve a descargar productos aunque el set no haya cambiado
import { parseArgs } from "node:util";
import { pool } from "../db.js";
import { refreshExploreStats } from "./explore-stats.js";
import { compactHistory } from "./history.js";
import { warmCache } from "./warm.js";
import { migrate } from "../migrate.js";
import { HISTORY_MIN_MARKET, fillPrevFromHistory, refreshMainPrices } from "./derived.js";
import { groupDate, tcgcsv, toPriceRow, toProductRow, weekStart, type TcgcsvGroup } from "./tcgcsv.js";

const CONCURRENCY = Number(process.env.SYNC_CONCURRENCY ?? 4);

const { values: args } = parseArgs({
  options: {
    games: { type: "string" },
    "max-sets": { type: "string" },
    full: { type: "boolean", default: false },
  },
});

async function upsertProducts(rows: ReturnType<typeof toProductRow>[]) {
  if (!rows.length) return;
  await pool.query(
    `insert into products (id, game_id, set_id, name, clean_name, number, rarity, is_card, image_url, tcgplayer_url, extended, updated_at)
     select id, game_id, set_id, name, clean_name, number, rarity, is_card, image_url, tcgplayer_url, extended, now()
     from jsonb_to_recordset($1::jsonb) as x(id int, game_id int, set_id int, name text, clean_name text, number text,
       rarity text, is_card boolean, image_url text, tcgplayer_url text, extended jsonb)
     on conflict (id) do update set
       game_id = excluded.game_id, set_id = excluded.set_id, name = excluded.name, clean_name = excluded.clean_name,
       number = excluded.number, rarity = excluded.rarity, is_card = excluded.is_card, image_url = excluded.image_url,
       tcgplayer_url = excluded.tcgplayer_url, extended = excluded.extended, updated_at = now()
     -- Solo si algo cambió: reescribir las 400 mil filas cada semana duplicaba el tamaño de la tabla.
     where (products.game_id, products.set_id, products.name, products.clean_name, products.number, products.rarity,
            products.is_card, products.image_url, products.tcgplayer_url, products.extended)
       is distinct from (excluded.game_id, excluded.set_id, excluded.name, excluded.clean_name, excluded.number,
            excluded.rarity, excluded.is_card, excluded.image_url, excluded.tcgplayer_url, excluded.extended)`,
    [JSON.stringify(rows)],
  );
}

async function upsertPrices(rows: ReturnType<typeof toPriceRow>[], week: string) {
  if (!rows.length) return;
  const json = JSON.stringify(rows);
  // Solo precios de productos que ya existen (TCGCSV a veces trae precios de productos recién agregados).
  const recordset = `jsonb_to_recordset($1::jsonb) as x(product_id int, sub_type text, low numeric, mid numeric,
       high numeric, market numeric, direct_low numeric) join products p on p.id = x.product_id`;
  await pool.query(
    `insert into prices_current (product_id, sub_type, low, mid, high, market, direct_low, updated_at)
     select x.product_id, x.sub_type, x.low, x.mid, x.high, x.market, x.direct_low, now() from ${recordset}
     on conflict (product_id, sub_type, source) do update set
       -- Si el precio guardado es de hace 5+ días pasa a ser el "anterior"; si se corre dos veces en la semana, se conserva.
       market_prev = case when prices_current.updated_at < now() - interval '5 days'
                          then prices_current.market else prices_current.market_prev end,
       low = excluded.low, mid = excluded.mid, high = excluded.high, market = excluded.market,
       direct_low = excluded.direct_low, updated_at = now()`,
    [json],
  );
  await pool.query(
    `insert into price_history (product_id, sub_type, week, market)
     select x.product_id, x.sub_type, $2::date, x.market from ${recordset}
     where x.market >= ${HISTORY_MIN_MARKET}
     on conflict (product_id, sub_type, source, week) do update set
       market = excluded.market`,
    [json, week],
  );
}

async function syncGroup(g: TcgcsvGroup, week: string, full: boolean, stats: Stats) {
  const prev = await pool.query<{ source_modified_on: Date | null }>("select source_modified_on from sets where id = $1", [g.groupId]);
  const modified = new Date(g.modifiedOn + "Z");
  const changed = full || !prev.rows[0]?.source_modified_on || prev.rows[0].source_modified_on.getTime() !== modified.getTime();

  await pool.query(
    `insert into sets (id, game_id, name, abbreviation, published_on, updated_at)
     values ($1, $2, $3, $4, $5, now())
     on conflict (id) do update set name = excluded.name, abbreviation = excluded.abbreviation,
       published_on = excluded.published_on, updated_at = now()`,
    [g.groupId, g.categoryId, g.name, g.abbreviation, groupDate(g.publishedOn)],
  );

  if (changed) {
    const products = await tcgcsv.products(g.categoryId, g.groupId);
    await upsertProducts(products.map(toProductRow));
    stats.products += products.length;
    stats.setsRefreshed++;
  }
  const prices = await tcgcsv.prices(g.categoryId, g.groupId);
  await upsertPrices(prices.map(toPriceRow), week);
  stats.prices += prices.length;
  // Se marca al final: si algo falla, la próxima corrida vuelve a bajar los productos del set.
  if (changed) await pool.query("update sets set source_modified_on = $2 where id = $1", [g.groupId, modified]);
}

interface Stats { games: number; sets: number; setsRefreshed: number; products: number; prices: number; failedSets: number[] }

async function main() {
  await migrate();
  const week = weekStart(new Date());
  const stats: Stats = { games: 0, sets: 0, setsRefreshed: 0, products: 0, prices: 0, failedSets: [] };
  const run = await pool.query<{ id: string }>("insert into sync_runs (source) values ('tcgcsv') returning id");
  const runId = run.rows[0].id;

  try {
    const cats = await tcgcsv.categories();
    for (const c of cats) {
      await pool.query("update games set name = $2, updated_at = now() where id = $1", [c.categoryId, c.name]);
    }
    const gameIds = args.games
      ? args.games.split(",").map(Number)
      : (await pool.query<{ id: number }>("select id from games where enabled order by id")).rows.map((r) => r.id);

    for (const gameId of gameIds) {
      const cat = cats.find((c) => c.categoryId === gameId);
      if (!cat) { console.warn(`categoryId ${gameId} no existe en TCGCSV, se omite`); continue; }
      await pool.query(
        `insert into games (id, name, display_name, enabled) values ($1, $2, $3, true) on conflict (id) do nothing`,
        [cat.categoryId, cat.name, cat.displayName],
      );
      let groups = await tcgcsv.groups(gameId);
      if (args["max-sets"]) groups = groups.slice(0, Number(args["max-sets"]));
      console.log(`${cat.name}: ${groups.length} sets`);
      stats.games++;

      let i = 0;
      const worker = async () => {
        while (i < groups.length) {
          const g = groups[i++];
          try {
            await syncGroup(g, week, args.full!, stats);
            stats.sets++;
          } catch (e) {
            stats.failedSets.push(g.groupId);
            console.error(`  falló set ${g.groupId} (${g.name}):`, (e as Error).message);
          }
        }
      };
      await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    }

    const prevFilled = await fillPrevFromHistory(week);
    const mainUpdated = await refreshMainPrices();
    console.log(`precio anterior desde historial: ${prevFilled}; precios principales actualizados: ${mainUpdated}`);

    await refreshExploreStats();
    // Lo de más de 6 meses queda en un punto por mes (ver sync/history.ts).
    console.log(`historial compactado: ${await compactHistory()} filas`);
    // Respuestas pesadas ya armadas para la web (ver sync/warm.ts). Si falla, la web las arma sola.
    console.log(`respuestas guardadas: ${await warmCache().catch((e) => `falló (${(e as Error).message})`)}`);

    const status = stats.failedSets.length ? "partial" : "ok";
    await pool.query("update sync_runs set finished_at = now(), status = $2, stats = $3 where id = $1", [runId, status, stats]);
    console.log("listo", stats);
  } catch (e) {
    await pool.query("update sync_runs set finished_at = now(), status = 'error', stats = $2, error = $3 where id = $1", [
      runId, stats, String((e as Error).stack ?? e),
    ]);
    throw e;
  }
}

main()
  .then(() => pool.end())
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
