// MiColector · Ventas de eBay (extensión para Edge o Chrome en tu PC).
// Una vez por semana, a la hora que elijas, abre una pestaña de ebay.com en segundo plano y lee las ventas
// de las cartas que pide MiColector, despacio, con tu sesión normal de eBay. Si eBay pide captcha o
// iniciar sesión, se detiene y se apaga sola hasta que tú la vuelvas a encender. No se evade nada.
import { runInPage } from "./runner.js";

const API = "https://micolector.vercel.app/api";
const DEFAULTS = { enabled: false, token: "", day: 2, hour: 13, limit: 60, lastRun: 0, status: null, running: false };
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
      run("manual");
      reply({ ok: true });
    });
    return true;
  }
  if (msg?.type === "avance") {
    // El avance llega desde la pestaña de eBay; también despierta la extensión si el navegador la durmió.
    if (msg.status.finished) finish(msg.status);
    else {
      get().then((s) => set({ status: { ...s.status, ...msg.status } }));
      chrome.action.setBadgeText({ text: String(msg.status.done) });
    }
  }
});

async function finish(result) {
  const s = await get();
  if (!s.running) return; // ya se cerró
  const blocked = /verificación|sesión/.test(result.stopped ?? "");
  await set({
    running: false,
    status: { ...s.status, ...result, finished: true, ended: new Date().toISOString() },
    ...(blocked ? { enabled: false } : {}),
  });
  chrome.action.setBadgeText({ text: blocked ? "!" : "" });
  if (blocked) chrome.action.setBadgeBackgroundColor({ color: "#FF6F8E" });
  const { tabToClose } = await chrome.storage.local.get({ tabToClose: null });
  if (tabToClose) {
    chrome.tabs.remove(tabToClose).catch(() => {});
    chrome.storage.local.remove("tabToClose");
  }
}

async function run(kind) {
  const s = await get();
  await set({ running: true, lastRun: Date.now(), status: { kind, started: new Date().toISOString(), done: 0, total: 0, finished: false } });
  chrome.action.setBadgeBackgroundColor({ color: "#B39DFF" });
  try {
    let [tab] = await chrome.tabs.query({ url: "https://www.ebay.com/*" });
    if (!tab) {
      tab = await chrome.tabs.create({ url: "https://www.ebay.com/", active: false, pinned: true });
      await set({ tabToClose: tab.id });
      await waitLoaded(tab.id);
    }
    const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: runInPage, args: [API, s.token, s.limit] });
    await finish(res?.result ?? { stopped: "la pestaña de eBay no respondió", finished: true });
  } catch (e) {
    await finish({ stopped: "error: " + (e?.message ?? e), finished: true });
  }
}

function waitLoaded(tabId) {
  return new Promise((resolve) => {
    const t = setTimeout(done, 30000);
    function done() { clearTimeout(t); chrome.tabs.onUpdated.removeListener(on); resolve(); }
    function on(id, info) { if (id === tabId && info.status === "complete") done(); }
    chrome.tabs.onUpdated.addListener(on);
  });
}
