// Copia el motor del escáner (onnxruntime-web) a la web exportada, en /vendor/ort/.
// Así su código corre desde nuestro dominio y no desde un CDN ajeno (la CSP solo deja scripts propios).
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// npm lo instala en la raíz del monorepo (dependencia de apps/api).
const pkgDir = fileURLToPath(new URL("../node_modules/onnxruntime-web/", import.meta.url));
// Es dependencia opcional: si no se instaló, la web se publica igual (solo el escáner no podría leer).
if (!existsSync(join(pkgDir, "package.json"))) {
  console.warn("Aviso: onnxruntime-web no está instalado; el escáner no funcionará en esta web.");
  process.exit(0);
}
const { version } = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8"));
const src = join(pkgDir, "dist");
const out = fileURLToPath(new URL(`../apps/app/dist/vendor/ort/`, import.meta.url));
mkdirSync(out, { recursive: true });
for (const f of ["ort.wasm.min.js", "ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"]) copyFileSync(join(src, f), join(out, f));
console.log(`onnxruntime-web ${version} copiado a ${out}`);
