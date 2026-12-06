// Uso: npm run portadas-jp -w api [-- --todas] [--only onepiece,digimon,dbfw,unionarena,gundam]
// Busca la foto del producto de cada set japonés oficial en su sitio. Sin --todas, solo los sets que aún no tienen.
import { parseArgs } from "node:util";
import { clearApiCache } from "../cache.js";
import { pool } from "../db.js";
import { migrate } from "../migrate.js";
import { syncJapanCovers } from "./jp-covers.js";

const { values } = parseArgs({ options: { todas: { type: "boolean" }, only: { type: "string" } } });

await migrate();
const stats = await syncJapanCovers({ onlyMissing: !values.todas, only: values.only?.split(",") });
console.log("Portadas de sets japoneses:", stats);
if (Object.values(stats).some((s) => s.covers > 0)) await clearApiCache();
await pool.end();
