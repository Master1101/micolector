// Arma la publicación de Cloudflare Workers (ver wrangler.jsonc y docs/cloudflare.md):
//   - la web de Expo como archivos estáticos en .cloudflare/public, con sus cabeceras en _headers
//   - la API la empaqueta wrangler desde apps/api/src/worker.ts al publicar
// Si hay DATABASE_URL (variable de compilación en Cloudflare), antes aplica las migraciones nuevas de la base:
// si fallan, no se publica.
import { execSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import { buildWebStatic } from "./web-static.mjs";

const out = ".cloudflare/public";
rmSync(".cloudflare", { recursive: true, force: true });

if (process.env.DATABASE_URL) {
  execSync("npm run migrate -w api", { stdio: "inherit" });
} else {
  console.log("Sin DATABASE_URL: no se aplican migraciones.");
}

const { headers } = buildWebStatic(out);

// Cabeceras de seguridad en todo el sitio (worker.ts las copia también a la API y a las páginas con SEO).
const block = (path, h) => [path, ...Object.entries(h).map(([k, v]) => `  ${k}: ${v}`)].join("\n");
writeFileSync(
  `${out}/_headers`,
  [
    block("/*", headers),
    // Los archivos de la app llevan su huella en el nombre: el navegador puede guardarlos para siempre.
    block("/_expo/static/*", { "cache-control": "public, max-age=31536000, immutable" }),
    // Motor del escáner (copiado por scripts/copy-ort.mjs).
    block("/vendor/ort/*", { "cache-control": "public, max-age=86400" }),
    // El service worker siempre se revisa en la red, para que las versiones nuevas lleguen.
    block("/sw.js", { "cache-control": "no-cache", "service-worker-allowed": "/" }),
    block("/version.json", { "cache-control": "no-cache" }),
    "",
  ].join("\n\n"),
);
console.log("Salida de Cloudflare lista en", out);
