// Arma el despliegue de Vercel con su Build Output API (https://vercel.com/docs/build-output-api):
//   - la web de Expo como archivos estáticos
//   - la API como una sola función de Node empaquetada con esbuild
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { build } from "esbuild";
import { buildWebStatic } from "./web-static.mjs";

const out = ".vercel/output";
rmSync(out, { recursive: true, force: true });

// 1. Web (ver scripts/web-static.mjs).
const { headers, indexFile } = buildWebStatic(`${out}/static`);

// 2. API
const fn = `${out}/functions/api.func`;
mkdirSync(fn, { recursive: true });
await build({
  entryPoints: ["apps/api/src/vercel.ts"],
  outfile: `${fn}/index.mjs`,
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  external: ["pg-native"],
  // Algunas dependencias usan require(); esto lo habilita dentro del ESM.
  banner: { js: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);" },
});
// La plantilla HTML va junto a la función: con ella arma el HTML de cada carta y set (SEO).
cpSync(indexFile, `${fn}/index.html`);
writeFileSync(
  `${fn}/.vc-config.json`,
  JSON.stringify(
    // cle1 (Cleveland) es la región de AWS us-east-2, la misma de la base de Neon: cada consulta tarda ~1 ms en vez de ~12.
    { runtime: "nodejs22.x", handler: "index.mjs", launcherType: "Nodejs", maxDuration: 10, regions: ["cle1"] },
    null,
    2,
  ),
);

// 3. Rutas: primero archivos estáticos, luego la API, y todo lo demás a la app (SPA).
writeFileSync(
  `${out}/config.json`,
  JSON.stringify(
    {
      version: 3,
      // Avisos de alertas de precio por correo, diario a las 9:00 a.m. de CDMX (15:00 UTC).
      crons: [{ path: "/api/cron/avisos", schedule: "0 15 * * *" }],
      routes: [
        // Cabeceras de seguridad (CSP, HSTS, etc.) en todo el sitio: ver scripts/security-headers.mjs.
        { src: "^/(.*)$", headers, continue: true },
        // Motor del escáner (copiado por scripts/copy-ort.mjs).
        { src: "^/vendor/ort/.*\\.mjs$", headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "public, max-age=86400" }, continue: true },
        { src: "^/vendor/ort/.*\\.wasm$", headers: { "content-type": "application/wasm", "cache-control": "public, max-age=86400" }, continue: true },
        // Los archivos de la app llevan su huella en el nombre: el navegador puede guardarlos para siempre.
        { src: "^/_expo/static/(.*)$", headers: { "cache-control": "public, max-age=31536000, immutable" }, continue: true },
        // El service worker siempre se revisa en la red, para que las versiones nuevas lleguen.
        { src: "^/sw\\.js$", headers: { "cache-control": "no-cache", "service-worker-allowed": "/" }, continue: true },
        { src: "^/manifest\\.webmanifest$", headers: { "content-type": "application/manifest+json" }, continue: true },
        { handle: "filesystem" },
        { src: "^/api(?:/(.*))?$", dest: "/api?__path=$1" },
        // Cartas, sets y juegos con su propio título, foto y resumen para buscadores y links compartidos
        // (/card/123-charizard-ex-obsidian-flames, /set/45-obsidian-flames, /precios/pokemon); y el mapa del sitio.
        { src: "^/(card|set)/(\\d+(?:-[a-z0-9-]*)?)/?$", dest: "/api?__path=seo/$1/$2" },
        { src: "^/precios/([a-z0-9-]+)/?$", dest: "/api?__path=seo/precios/$1" },
        { src: "^/(sitemap(?:-[a-z0-9-]+)?\\.xml)$", dest: "/api?__path=$1" },
        { src: "^/(.*)$", dest: "/index.html" },
      ],
    },
    null,
    2,
  ),
);
console.log("Salida de Vercel lista en", out);
