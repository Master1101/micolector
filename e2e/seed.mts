// Datos mínimos para la prueba e2e: un juego, un set y dos cartas con precio. Uso: npx tsx e2e/seed.ts
import { pool } from "../apps/api/src/db.js";
import { migrate } from "../apps/api/src/migrate.js";
import { refreshMainPrices } from "../apps/api/src/sync/derived.js";

await migrate();
await pool.query("insert into games (id, name, display_name, enabled) values (980001, 'E2E', 'Juego E2E', true) on conflict (id) do nothing");
await pool.query("insert into sets (id, game_id, name) values (980001, 980001, 'Set E2E') on conflict (id) do nothing");
await pool.query(
  `insert into products (id, game_id, set_id, name, number, rarity, is_card, main_sub_type) values
     (980101, 980001, 980001, 'Dragón de Prueba', '001/100', 'Rare', true, 'Holofoil'),
     (980102, 980001, 980001, 'Hada de Prueba', '002/100', 'Common', true, 'Normal')
   on conflict (id) do nothing`,
);
await pool.query(
  `insert into prices_current (product_id, sub_type, market, market_prev) values
     (980101, 'Holofoil', 25, 20), (980102, 'Normal', 3, 3)
   on conflict do nothing`,
);
await refreshMainPrices();
console.log("datos e2e listos");
await pool.end();
