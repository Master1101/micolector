// Vuelve a revisar los precios de eBay y de PriceCharting de las cartas japonesas normales: quita las ventas que por su precio son de
// una alterna o un premio de torneo. Uso: npm run revisar-japonesas -w api
import { pool } from "../db.js";
import { migrate } from "../migrate.js";
import { recheckJapanese, recheckSaved } from "./ebay-queue.js";
import { recheckPcNormals } from "../pricecharting.js";

await migrate();
console.log("Ventas de eBay revisadas con el filtro actual:", await recheckSaved());
console.log("Precios japoneses revisados:", await recheckJapanese());
console.log("Precios de PriceCharting revisados:", await recheckPcNormals());
await pool.end();
