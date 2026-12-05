// Vuelve a revisar los precios de eBay de las cartas japonesas normales: quita las ventas que por su precio son de
// una alterna o un premio de torneo. Uso: npm run revisar-japonesas -w api
import { pool } from "../db.js";
import { migrate } from "../migrate.js";
import { recheckJapanese } from "./ebay-queue.js";

await migrate();
console.log("Precios japoneses revisados:", await recheckJapanese());
await pool.end();
