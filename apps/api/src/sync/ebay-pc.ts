// Ventas de eBay desde la PC de Ogar, con un navegador (Microsoft Edge) y la cuenta de eBay del proyecto (no la personal).
//   Primera vez:   npm run ebay:pc -- --login      abre eBay para iniciar sesión a mano; la sesión queda guardada.
//   Cada semana:   npm run ebay:pc -- --limit 300  consulta la fila despacio (6 a 10 s por carta).
// Si eBay pide verificación (captcha) o volver a iniciar sesión, se detiene: no se resuelven captchas ni se evade nada.
// La sesión vive en EBAY_PROFILE_DIR (por defecto %USERPROFILE%\.micolector\ebay-perfil). DATABASE_URL va en apps/api/.env.
import { homedir } from "node:os";
import { join } from "node:path";
import { pool } from "../db.js";
import { runQueue } from "./ebay-queue.js";

const arg = (k: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
const LOGIN = process.argv.includes("--login");
const LIMIT = Math.min(Number(arg("--limit") ?? 300), 1000);
const PROFILE = process.env.EBAY_PROFILE_DIR ?? join(homedir(), ".micolector", "ebay-perfil");
const CHANNEL = process.env.EBAY_BROWSER ?? "msedge"; // Edge viene con Windows; "chrome" también sirve.

const { chromium } = await import("playwright-core");
const ctx = await chromium.launchPersistentContext(PROFILE, { channel: CHANNEL, headless: false, locale: "en-US", viewport: { width: 1280, height: 900 } });
const page = ctx.pages()[0] ?? (await ctx.newPage());

try {
  if (LOGIN) {
    await page.goto("https://signin.ebay.com/ws/eBayISAPI.dll?SignIn&ru=https%3A%2F%2Fwww.ebay.com%2F");
    console.log("Inicia sesión en la ventana con la cuenta de eBay del proyecto. Tienes 10 minutos; se cierra sola al terminar.");
    await page.waitForURL((u) => !/signin\.ebay\./i.test(u.href), { timeout: 10 * 60_000 });
    await page.waitForTimeout(3000);
    console.log("Listo: sesión guardada. Ya puedes correr npm run ebay:pc");
  } else {
    const r = await runQueue({
      limit: LIMIT,
      delayMs: () => 6000 + Math.floor(Math.random() * 4000),
      load: async (url) => {
        const res = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60_000 });
        // eBay a veces redirige justo después de cargar: esperamos a que la página se asiente antes de leerla.
        // Si donde termina es una verificación o el inicio de sesión, runQueue se detiene.
        let html = "";
        for (let i = 0; i < 5 && !html; i++) {
          await page.waitForLoadState("load", { timeout: 30_000 }).catch(() => {});
          await page.waitForTimeout(1500);
          html = await page.content().catch(() => "");
        }
        if (!html) throw new Error("la página no terminó de cargar");
        return { html, url: page.url(), status: page.url() === res?.url() ? (res?.status() ?? 0) : 200 };
      },
    });
    if (r.blocked) console.log("Si fue el inicio de sesión, corre otra vez con --login.");
    process.exitCode = r.blocked ? 2 : 0;
  }
} finally {
  await ctx.close();
  await pool.end();
}
