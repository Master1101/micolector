// MiColector · Ventas de eBay y PriceCharting (extensión para Edge o Chrome en tu PC).
// Una vez por semana, a la hora que elijas, abre una pestaña de ebay.com en segundo plano y lee las ventas
// de las cartas que pide MiColector, despacio, con tu sesión normal de eBay. Si eBay pide captcha o
// iniciar sesión, se detiene y se apaga sola hasta que tú la vuelvas a encender. No se evade nada.
// Después abre pricecharting.com y lee las páginas de los sets japoneses (One Piece, Fusion World y Gundam),
// también despacio; si PriceCharting pide verificación, se detiene esa parte.
import { runInPage } from "./runner.js";
import { runPcInPage } from "./runner-pc.js";

const API = "https://micolector.ogcmaster11.workers.dev/api";
const DEFAULTS = { enabled: false, token: "", day: 2, hour: 13, limit: 60, lastRun: 0, status: null, running: false,
  pc: true, pcLimit: 40, pcStatus: null };
const MIN_GAP_MS = 20 * 60 * 60 * 1000; // nunca dos corridas en menos de 20 horas

const get = () => chrome.storage.local.get(DEFAULTS);
const set = (v) => chrome.storage.local.set(v);

chrome.runtime.onInstalled.addListener(() => chrome.alarms.create("revisar", { periodInMinutes: 30, delayInMinutes: 1 }));
chrome.runtime.onStartup.addListener(() => chrome.alarms.create("revisar", { periodInMinutes: 30, delayInMinutes: 1 }));

/** Último momento programado (día y hora de la semana) que ya pasó. */
function lastSlot(day, hour, now = new Date()) {
  const d = new Date(now);
  d.setHours(hour, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() - day + 7) % 7));
  if (d > now) d.setDate(d.getDate() - 7);
  return d.getTime();
}

chrome.alarms.onAlarm.addListener(async (a) => {
  if (a.name !== "revisar") return;
  const s = await get();
  // Si la pestaña se cerró a media corrida, se libera después de 3 horas.
  if (s.running && Date.now() - s.lastRun > 3 * 60 * 60 * 1000) {
    s.running = false;
    await set({ running: false });
  }
  // Si la PC estaba apagada a la hora elegida, corre en cuanto se pueda (una vez).
  if (s.enabled && !s.running && s.lastRun < lastSlot(s.day, s.hour) && Date.now() - s.lastRun > MIN_GAP_MS) run("programada");
});

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.type === "correr") {
    get().then((s) => {
      if (s.running) return reply({ ok: false, error: "Ya está corriendo." });
      if (!s.token) return reply({ ok: false, error: "Falta el token." });
      if (msg.only === "pc" && !s.pc) return reply({ ok: false, error: "PriceCharting está apagado." });
      run("manual", msg.only === "pc");
      reply({ ok: true });
    });
    return true;
  }
  if (msg?.type === "avance-pc") {
    get().then((s) => set({ pcStatus: { ...s.pcStatus, ...msg.status } }));
    if (!msg.status.finished) chrome.action.setBadgeText({ text: "P" + msg.status.sets });
  }
  if (msg?.type === "avance") {
    // El avance llega desde la pestaña de eBay; también mantiene despierta la extensión mientras corre.
    get().then((s) => set({ status: { ...s.status, ...msg.status } }));
    if (!msg.status.finished) chrome.action.setBadgeText({ text: String(msg.status.done) });
  }
});

/** Cierra la parte de eBay: guarda el resultado y, si eBay frenó, apaga la extensión. */
async function finishEbay(result) {
  const s = await get();
  const blocked = /verificación|sesión/.test(result.stopped ?? "");
  await set({
    status: { ...s.status, ...result, finished: true, ended: new Date().toISOString() },
    ...(blocked ? { enabled: false } : {}),
  });
  return blocked;
}

/** Abre (o reusa) una pestaña del sitio en segundo plano; la que abrimos se cierra al terminar. */
async function siteTab(match, url, opened) {
  let [tab] = await chrome.tabs.query({ url: match });
  if (!tab) {
    tab = await chrome.tabs.create({ url, active: false, pinned: true });
    opened.push(tab.id);
    await waitLoaded(tab.id);
  }
  return tab;
}

async function run(kind, onlyPc = false) {
  const s = await get();
  await set({ running: true, lastRun: Date.now(),
    ...(onlyPc ? {} : { status: { kind, started: new Date().toISOString(), done: 0, total: 0, finished: false } }) });
  chrome.action.setBadgeBackgroundColor({ color: "#B39DFF" });
  const opened = [];
  let blocked = false;
  if (!onlyPc) try {
    const tab = await siteTab("https://www.ebay.com/*", "https://www.ebay.com/", opened);
    const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: runInPage, args: [API, s.token, s.limit] });
    blocked = await finishEbay(res?.result ?? { stopped: "la pestaña de eBay no respondió", finished: true });
  } catch (e) {
    blocked = await finishEbay({ stopped: "error: " + (e?.message ?? e), finished: true });
  }
  if (s.pc) {
    await set({ pcStatus: { kind, started: new Date().toISOString(), sets: 0, total: 0, finished: false } });
    try {
      const tab = await siteTab("https://www.pricecharting.com/*", "https://www.pricecharting.com/", opened);
      const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: runPcInPage, args: [API, s.token, s.pcLimit] });
      const r = res?.result ?? { stopped: "la pestaña de PriceCharting no respondió", finished: true };
      await set({ pcStatus: { ...(await get()).pcStatus, ...r, finished: true, ended: new Date().toISOString() } });
    } catch (e) {
      await set({ pcStatus: { ...(await get()).pcStatus, stopped: "error: " + (e?.message ?? e), finished: true, ended: new Date().toISOString() } });
    }
  }
  await set({ running: false });
  chrome.action.setBadgeText({ text: blocked ? "!" : "" });
  if (blocked) chrome.action.setBadgeBackgroundColor({ color: "#FF6F8E" });
  for (const id of opened) chrome.tabs.remove(id).catch(() => {});
}

function waitLoaded(tabId) {
  return new Promise((resolve) => {
    const t = setTimeout(done, 30000);
    function done() { clearTimeout(t); chrome.tabs.onUpdated.removeListener(on); resolve(); }
    function on(id, info) { if (id === tabId && info.status === "complete") done(); }
    chrome.tabs.onUpdated.addListener(on);
  });
}
