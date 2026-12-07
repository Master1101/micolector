// Consulta las ventas de eBay de las cartas pedidas (fichas abiertas y portafolios). Uso: npm run ebay -- --limit 120
// Va despacio (una consulta cada pocos segundos), se identifica, y si eBay bloquea o pide verificación se detiene.
// Ojo: eBay hoy pide iniciar sesión para ver vendidas, así que este trabajo se detiene en la primera; lo hace la PC (ebay-pc.ts).
import { pool } from "../db.js";
import { runQueue } from "./ebay-queue.js";

const arg = (k: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
const LIMIT = Math.min(Number(arg("--limit") ?? 120), 500);
const DELAY_MS = Number(process.env.EBAY_DELAY_MS ?? 4000);
const UA = "Mozilla/5.0 (compatible; TCGHitsBot/1.0; +https://micolector.ogcmaster11.workers.dev)";

await runQueue({
  limit: LIMIT,
  delayMs: () => DELAY_MS,
  load: async (url) => {
    const res = await fetch(url, { headers: { "user-agent": UA, "accept-language": "en-US,en;q=0.9" } });
    return { html: await res.text(), url: res.url, status: res.status };
  },
});
await pool.end();
