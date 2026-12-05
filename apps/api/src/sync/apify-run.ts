// Carga ventas PSA de un dataset de Apify (vendidas de eBay). Uso:
//   npm run apify -w api -- --url "https://api.apify.com/v2/datasets/<id>/items?format=json&clean=true[&signature=...]" [--dry]
//   npm run apify -w api -- --file ventas.json[.gz] [--dry]
// --sin-fotos no lee las etiquetas PSA de las fotos (más rápido, empata menos).
// --dry solo cuenta cuántas empatan y muestra ejemplos, sin escribir en la base.
import { readFile, writeFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { pool } from "../db.js";
import { migrate } from "../migrate.js";
import { type ApifyItem, importApify } from "./apify-psa.js";
import { createLabelReader } from "./psa-label.js";
import { recheckJapanese } from "./ebay-queue.js";

const arg = (k: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
const url = arg("--url"), file = arg("--file"), dry = process.argv.includes("--dry"), noPhotos = process.argv.includes("--sin-fotos");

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
  // Archivo .json o .json.gz (los datasets guardados en el repo van comprimidos).
  const raw = await readFile(file);
  items = JSON.parse((file.endsWith(".gz") ? gunzipSync(raw) : raw).toString("utf8"));
} else {
  throw new Error("Falta --url o --file");
}
if (!Array.isArray(items)) throw new Error("El dataset no es una lista de ventas");

await migrate();
const label = url ? new URL(url).pathname.split("/")[3] : file!.split("/").pop()!.replace(/\.json(\.gz)?$/, "");
const readLabel = noPhotos ? undefined : await createLabelReader({ cacheFile: process.env.APIFY_LABEL_CACHE });
const misses: { title: string; label: string | null; reason: string }[] = [];
const stats = await importApify(items as ApifyItem[], { dryRun: dry, label, readLabel, onMiss: (m) => misses.push(m) });
// Las alternas del dataset pueden llegar después de su normal: al final se revisan otra vez las normales por precio.
if (!dry) console.log("Normales japonesas revisadas por precio:", await recheckJapanese());
if (process.env.APIFY_MISSES) await writeFile(process.env.APIFY_MISSES, JSON.stringify(misses, null, 1));
const { sample, ...rest } = stats;
console.log(dry ? "Prueba (no se escribió nada):" : "Listo:", rest);
for (const s of sample.slice(0, Number(process.env.APIFY_SAMPLE ?? 15))) console.log(`  ${s.photo ? "[foto] " : ""}${s.grade || "suelta"} #${s.product_id} ${s.name}  <=  ${s.title}`);
await pool.end();
