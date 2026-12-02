// Recalcula solo las estadísticas de Explorar (sin descargar precios). Uso: npm run stats
import { pool } from "../db.js";
import { migrate } from "../migrate.js";
import { refreshExploreStats } from "./explore-stats.js";

await migrate();
await refreshExploreStats();
await pool.end();
