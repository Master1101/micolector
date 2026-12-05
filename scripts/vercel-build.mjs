// Arma el despliegue de Vercel con su Build Output API (https://vercel.com/docs/build-output-api):
//   - la web de Expo como archivos estáticos
//   - la API como una sola función de Node empaquetada con esbuild
import { execSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { build } from "esbuild";
import { SECURITY_HEADERS } from "./security-headers.mjs";

const out = ".vercel/output";
rmSync(out, { recursive: true, force: true });

// 1. Web (EXPO_PUBLIC_API_URL=/api para usar la API del mismo dominio).
execSync("npm run build:web -w app", {
  stdio: "inherit",
  env: { ...process.env, EXPO_PUBLIC_API_URL: process.env.EXPO_PUBLIC_API_URL ?? "/api" },
});
cpSync("apps/app/dist", `${out}/static`, { recursive: true });

// Título y descripción en el HTML inicial, para buscadores y vistas previas de links (no ejecutan la app).
const indexFile = `${out}/static/index.html`;
const meta = [
  '<meta name="description" content="Precios semanales de cartas y producto sellado de Pokémon, Magic, Yu-Gi-Oh!, One Piece y más. Lleva el valor de tu colección en pesos o dólares.">',
  '<meta property="og:title" content="MiColector · Precios de cartas TCG">',
  '<meta property="og:description" content="Consulta precios de cartas coleccionables y sigue el valor de tu colección.">',
  '<meta property="og:type" content="website">',
  '<meta name="theme-color" content="#0A0812">',
  // Web instalable en el celular (PWA).
  // Las fotos de cartas vienen del CDN de TCGplayer: abrir la conexión desde el inicio adelanta la foto principal.
  '<link rel="preconnect" href="https://tcgplayer-cdn.tcgplayer.com">',
  '<link rel="manifest" href="/manifest.webmanifest">',
  '<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">',
  '<meta name="apple-mobile-web-app-capable" content="yes">',
  '<meta name="apple-mobile-web-app-title" content="MiColector">',
  '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">',
].join("");
writeFileSync(
  indexFile,
  readFileSync(indexFile, "utf8")
    // La página está en español: lectores de pantalla y traductores lo necesitan (Expo la exporta como "en").
    .replace(/<html lang="[^"]*"/, '<html lang="es-MX"')
    .replace(/<title>[^<]*<\/title>/, `<title>MiColector · Precios de cartas TCG</title>${meta}`),
);

// Qué commit quedó publicado: el flujo "Publicar en Vercel" lo revisa después de cada merge.
let commit = process.env.VERCEL_GIT_COMMIT_SHA;
if (!commit) {
  try { commit = execSync("git rev-parse HEAD").toString().trim(); } catch { commit = "desconocido"; }
}
writeFileSync(`${out}/static/version.json`, JSON.stringify({ commit, built_at: new Date().toISOString() }));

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
  JSON.stringify({ runtime: "nodejs22.x", handler: "index.mjs", launcherType: "Nodejs", maxDuration: 10 }, null, 2),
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
        { src: "^/(.*)$", headers: SECURITY_HEADERS, continue: true },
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
        // Cartas y sets con su propio título e imagen para buscadores y links compartidos; y el mapa del sitio.
        { src: "^/(card|set)/(\\d+)/?$", dest: "/api?__path=seo/$1/$2" },
        { src: "^/sitemap\\.xml$", dest: "/api?__path=sitemap.xml" },
        { src: "^/(.*)$", dest: "/index.html" },
      ],
    },
    null,
    2,
  ),
);
console.log("Salida de Vercel lista en", out);
