// Carga ventas PSA de un dataset de Apify (vendidas de eBay). Uso:
//   npm run apify -w api -- --url "https://api.apify.com/v2/datasets/<id>/items?format=json&clean=true[&signature=...]" [--dry]
//   npm run apify -w api -- --file ventas.json [--dry]
// --dry solo cuenta cuántas empatan y muestra ejemplos, sin escribir en la base.
import { readFile } from "node:fs/promises";
import { pool } from "../db.js";
import { migrate } from "../migrate.js";
import { type ApifyItem, importApify } from "./apify-psa.js";

const arg = (k: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
const url = arg("--url"), file = arg("--file"), dry = process.argv.includes("--dry");

let items: unknown;
if (url) {
  const u = new URL(url);
  if (u.protocol !== "https:" || u.hostname !== "api.apify.com" || !/^\/v2\/datasets\/[A-Za-z0-9]+\/items$/.test(u.pathname)) {
    throw new Error("La URL debe ser de un dataset de Apify: https://api.apify.com/v2/datasets/<id>/items");
  }
  u.searchParams.set("format", "json");
  u.searchParams.set("clean", "true");
  const res = await fetch(u);
  if (!res.ok) throw new Error(`Apify respondió ${res.status}`);
  items = await res.json();
} else if (file) {
  items = JSON.parse(await readFile(file, "utf8"));
} else {
  throw new Error("Falta --url o --file");
}
if (!Array.isArray(items)) throw new Error("El dataset no es una lista de ventas");

await migrate();
const label = url ? new URL(url).pathname.split("/")[3] : file!;
const stats = await importApify(items as ApifyItem[], { dryRun: dry, label });
const { sample, ...rest } = stats;
console.log(dry ? "Prueba (no se escribió nada):" : "Listo:", rest);
for (const s of sample.slice(0, Number(process.env.APIFY_SAMPLE ?? 15))) console.log(`  ${s.grade} #${s.product_id} ${s.name}  <=  ${s.title}`);
await pool.end();
