// Prueba de punta a punta en un navegador de verdad: cuenta nueva, cartas, alertas, portafolios, CSV,
// salir y volver a entrar, y "olvidé mi contraseña". Falla si alguna pantalla truena (error de JavaScript).
//
// Necesita la web exportada servida por e2e/serve.mjs (con la API local detrás) y los datos de e2e/seed.mts.
// Uso: E2E_URL=http://localhost:8081 node --test e2e/flujos.test.mjs
// CHROMIUM_PATH usa un Chromium ya instalado en vez del de playwright-core.
import { after, afterEach, before, test } from "node:test";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const BASE = (process.env.E2E_URL ?? "http://localhost:8081").replace(/\/$/, "");
const EMAIL = `e2e-${Date.now()}@micolector.test`;
const PASS = "secreto123";
const CARD = 980101, CARD_NAME = "Dragón de Prueba";

let browser, page;
const pageErrors = [];

before(async () => {
  browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  // El sitio elige idioma y moneda por el dispositivo: las pruebas usan español de México (textos en español, pesos).
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true, locale: "es-MX", timezoneId: "America/Mexico_City" });
  ctx.setDefaultTimeout(15_000);
  page = await ctx.newPage();
  page.on("pageerror", (e) => pageErrors.push(`${page.url()}: ${e.message}`));
  // Un 500 de nuestra API también cuenta como falla, aunque la pantalla lo disimule.
  // (503 es a propósito: "olvidé mi contraseña" sin correo configurado pide escribir desde Ayuda.)
  page.on("response", (r) => {
    if (r.url().startsWith(BASE + "/api/") && r.status() >= 500 && r.status() !== 503) pageErrors.push(`${r.status()} ${r.url()}`);
  });
});

// Si una prueba falla, guarda cómo se veía la pantalla (en CI se sube como artefacto).
afterEach(async (t) => {
  if (!page || t.passed !== false) return;
  mkdirSync("e2e/fallas", { recursive: true });
  await page.screenshot({ path: `e2e/fallas/${t.name.replace(/[^\w]+/g, "-")}.png`, fullPage: true }).catch(() => {});
});

after(async () => {
  await browser?.close();
});

const text = (t, exact = true) => page.getByText(t, { exact });
const go = (path) => page.goto(BASE + path);
// La fila de la carta dentro del portafolio (la lista de alertas también trae el nombre).
const row = () => text("Set E2E · 001/100");

test("crear cuenta muestra la bienvenida", async () => {
  await go("/portafolio");
  await page.getByPlaceholder("Tu nombre (opcional)").fill("Prueba E2E");
  await page.getByPlaceholder("Correo").fill(EMAIL);
  await page.getByPlaceholder("Contraseña (8 o más caracteres)").fill(PASS);
  await text("Crear cuenta").last().click();
  await text("Bienvenido a tu portafolio").waitFor();
});

test("buscar la carta y abrir su ficha", async () => {
  await go("/buscar");
  await page.getByPlaceholder(/Busca/i).first().fill("dragon de prueba");
  await text(CARD_NAME).first().click();
  await page.waitForURL(new RegExp(`/card/${CARD}`));
  await text("Precio actual").waitFor();
});

test("links con nombre: carta y precios del juego (SEO)", async () => {
  // El link viejo (solo número) lleva al que tiene nombre, y la app pinta la ficha encima del resumen para Google.
  await go(`/card/${CARD}`);
  await page.waitForURL(new RegExp(`/card/${CARD}-dragon-de-prueba-set-e2e$`));
  await text("Precio actual").waitFor();
  assert.equal(await page.locator("#mc-seo").count(), 0);
  assert.match(await page.locator('link[rel="canonical"]').getAttribute("href"), new RegExp(`/card/${CARD}-dragon-de-prueba-set-e2e$`));
  // Las migas llevan a "Precios de cartas Juego E2E" con su propio link.
  await page.getByRole("link", { name: "Juego E2E" }).first().click();
  await page.waitForURL(/\/precios\/juego-e2e$/);
  // Abre en las cartas del juego, de la más cara a la más barata.
  await text("Precio: más alto · Juego E2E").waitFor();
  assert.match(await page.title(), /Precios de cartas Juego E2E/);
  const map = await (await fetch(BASE + "/sitemap-paginas.xml")).text();
  assert.match(map, /\/precios\/juego-e2e<\/loc>/);
});

test("agregar la carta al portafolio", async () => {
  await go(`/card/${CARD}`);
  await page.getByLabel("Más").click();
  await text("Agregar").click();
  await text(/Ver portafolio/, false).waitFor();
  await go("/portafolio");
  await text(CARD_NAME).first().waitFor();
  await text(/2 piezas · 1 distinta/, false).waitFor();
});

test("crear una alerta y verla en el portafolio", async () => {
  await go(`/card/${CARD}`);
  await text("Si sube de").click();
  await page.getByLabel(/Precio objetivo en/).fill("30");
  await text("Crear alerta").click();
  await page.getByLabel("Borrar alerta").first().waitFor();
  await go("/portafolio");
  await text(/Tus alertas/, false).first().waitFor();
});

test("descargar el portafolio en CSV", async () => {
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByLabel("Descargar portafolio en CSV").click()]);
  const path = await download.path();
  const { readFile } = await import("node:fs/promises");
  const csv = await readFile(path, "utf8");
  assert.match(csv, new RegExp(CARD_NAME));
});

test("crear otro portafolio y mover la carta", async () => {
  await page.getByLabel("Crear portafolio nuevo").click();
  await page.getByPlaceholder(/Para vender/).fill("Para vender");
  await text("Crear").click();
  await text("Para vender").first().waitFor();
  // Volver al principal, elegir la carta y moverla.
  await text("Mi portafolio").first().click();
  await row().waitFor();
  await text("Seleccionar").click();
  await row().click();
  await text("Mover a…").click();
  await text("Para vender").last().click();
  await text("Mi portafolio está vacío.", false).or(text("Bienvenido a tu portafolio")).first().waitFor();
});

test("quitar la carta", async () => {
  await text("Para vender").first().click();
  await row().waitFor();
  await text("Seleccionar").click();
  await row().click();
  await text(/^Quitar 1$/, false).click();
  await text("Quitar").last().click();
  await text(/Para vender está vacío/, false).waitFor();
});

test("salir y volver a entrar", async () => {
  await text(/@micolector\.test ▾|Prueba E2E ▾/, false).first().click();
  await text("Cerrar sesión").click();
  await go("/portafolio");
  await text("¿Ya tienes cuenta? Inicia sesión").click();
  await page.getByPlaceholder("Correo").fill(EMAIL);
  await page.getByPlaceholder("Contraseña").fill("mal-contraseña");
  await text("Entrar").last().click();
  await text(/incorrect/i, false).first().waitFor();
  await page.getByPlaceholder("Contraseña").fill(PASS);
  await text("Entrar").last().click();
  await text("Para vender").first().waitFor();
});

test("olvidé mi contraseña responde sin revelar si la cuenta existe", async () => {
  await go(`/olvide?email=${encodeURIComponent(EMAIL)}`);
  await page.getByRole("button", { name: /Mandar|Enviar/ }).first().click();
  await text(/correo|revisa/i, false).first().waitFor();
});

test("páginas públicas abren sin errores", async () => {
  for (const path of ["/", "/explorar", "/buscar", "/planes", "/privacidad", "/terminos", "/ayuda", "/set/980001", "/no-existe"]) {
    await go(path);
    await page.waitForLoadState("networkidle").catch(() => {});
    assert.ok(!(await text("Algo salió mal").count()), `${path} mostró la pantalla de error`);
  }
});

test("ninguna pantalla tronó ni la API dio error 500", () => {
  assert.deepEqual(pageErrors, []);
});
