// Arma el despliegue de Vercel con su Build Output API (https://vercel.com/docs/build-output-api):
//   - la web de Expo como archivos estáticos
//   - la API como una sola función de Node empaquetada con esbuild
import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { build } from "esbuild";
import { CSP, SECURITY_HEADERS } from "./security-headers.mjs";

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
  // Verificación de Google Search Console (opcional): GOOGLE_SITE_VERIFICATION en Vercel. Ver docs/seo.md.
  process.env.GOOGLE_SITE_VERIFICATION
    ? `<meta name="google-site-verification" content="${process.env.GOOGLE_SITE_VERIFICATION.replace(/[^\w-]/g, "")}">`
    : "",
].join("");
// Arranque rápido (ver docs/velocidad.md). Sin esto el navegador baja ~1.5 MB de JavaScript, lo corre, y hasta
// entonces descubre qué pantalla abrir, pide su código y después sus datos: una cosa tras otra.
const jsDir = `${out}/static/_expo/static/js/web`;
const chunks = readdirSync(jsDir).filter((f) => f.endsWith(".js"));
const chunk = (prefix) => chunks.filter((f) => f.startsWith(prefix)).map((f) => `/_expo/static/js/web/${f}`);
// Código de cada pantalla, para pedirlo junto con el principal (los nombres llevan huella).
const routeChunks = {
  home: chunk("index-"), buscar: chunk("buscar-"), explorar: chunk("explorar-"), portafolio: chunk("portafolio-"),
  ficha: chunk("[id]-"), // ficha de carta y página de set (dos archivos chicos)
  precios: chunk("[game]-"), // "Precios de Pokémon" (/precios/pokemon)
};
const fontFile = readdirSync(`${out}/static/assets/assets/fonts`).find((f) => f.endsWith(".ttf"));
// Color de fondo de cada tema (de apps/app/src/theme.ts), para pintar el del usuario desde el inicio.
const themeBases = Object.fromEntries(
  [...readFileSync("apps/app/src/theme.ts", "utf8").matchAll(/id: "([a-z]+)"[^]*?base: "(#[0-9a-fA-F]{3,8})"/g)].map((m) => [m[1], m[2]]),
);
const boot = `(function(){try{
try{var th=${JSON.stringify(themeBases)}[localStorage.getItem("micolector.theme")];if(th)document.documentElement.style.background=th}catch(e){}
var d=document,p=location.pathname.replace(/\\/+$/,"")||"/",q=new URLSearchParams(location.search),R=${JSON.stringify(routeChunks)},js=chunk=>chunk.forEach(function(h){var l=d.createElement("link");l.rel="preload";l.as="script";l.href=h;d.head.appendChild(l)});
var api=["/api/fx"],m=p.match(/^\\/(card|set)\\/(\\d+)(?:-[a-z0-9-]*)?$/);
if(p==="/"){js(R.home);api.push("/api/explore")}
else if(p==="/explorar"){js(R.explorar);var g=Number(q.get("game"))||0;api.push("/api/explore"+(g?"?game="+g:""))}
else if(p==="/buscar"){js(R.buscar);if(!q.toString())api.push("/api/games")}
else if(p==="/portafolio")js(R.portafolio);
else if(/^\\/precios\\/[a-z0-9-]+$/.test(p)){js(R.precios);api.push("/api/games")}
else if(m){js(R.ficha);api.push("/api/"+m[1]+"s/"+m[2])}
var cur=null;try{cur=localStorage.getItem("micolector.currency")}catch(e){}
if(!cur)api.push("/api/geo");
var pre=window.__mcPre={};api.forEach(function(u){pre[u]=fetch(u)});
}catch(e){}})();`;
// La CSP solo deja correr scripts de nuestro dominio: este script en línea entra por su huella (sha256) exacta.
const bootHash = `'sha256-${createHash("sha256").update(boot).digest("base64")}'`;
const headers = {
  ...SECURITY_HEADERS,
  "content-security-policy": CSP.replace(/script-src ([^;]*)/, `script-src $1 ${bootHash}`),
};
const head = [
  // Fondo oscuro desde el primer instante (antes era blanco hasta que corría la app).
  `<style>html{background:#0A0812}#mc-boot{flex:1;display:flex;align-items:center;justify-content:center}#mc-boot i{width:56px;height:78px;border-radius:8px;background:linear-gradient(135deg,#7c5cff,#22d3ee 50%,#f472b6);opacity:.8;animation:mcb 1s ease-in-out infinite alternate}@keyframes mcb{to{opacity:.35;transform:scale(.94)}}@media (prefers-reduced-motion:reduce){#mc-boot i{animation:none}}</style>`,
  // Código de la base de la app (marco y barras), que antes se pedía hasta que corría el principal.
  ...chunk("_layout-").map((h) => `<link rel="preload" as="script" href="${h}">`),
  fontFile ? `<link rel="preload" as="font" type="font/ttf" crossorigin href="/assets/assets/fonts/${fontFile}">` : "",
  `<script>${boot}</script>`,
].join("");

writeFileSync(
  indexFile,
  readFileSync(indexFile, "utf8")
    .replace("</head>", `${head}</head>`)
    // Una carta brillante mientras arranca (solo CSS, no pesa nada); React lo reemplaza al pintar la primera pantalla.
    .replace('<div id="root"></div>', '<div id="root"><div id="mc-boot"><i></i></div></div>')
    // La página está en español: lectores de pantalla y traductores lo necesitan (Expo la exporta como "en").
    .replace(/<html lang="[^"]*"/, '<html lang="es-MX"')
    .replace(/<title>[^<]*<\/title>/, `<title>MiColector · Precios de cartas TCG</title>${meta}`),
);

// robots.txt con el dominio del sitio (PUBLIC_SITE_URL cuando haya dominio propio).
// La API no se bloquea: Google la necesita para pintar las páginas (su JSON lleva "noindex").
const site = (process.env.PUBLIC_SITE_URL ?? "https://micolector.vercel.app").replace(/\/$/, "");
writeFileSync(
  `${out}/static/robots.txt`,
  ["User-agent: *", "Allow: /", "Disallow: /cuenta", "Disallow: /portafolio", "Disallow: /lote", "Disallow: /olvide",
    "Disallow: /restablecer", "Disallow: /api/auth/", "Disallow: /api/portfolio", "", `Sitemap: ${site}/sitemap.xml`, ""].join("\n"),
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
