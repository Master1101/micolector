// MiColector · Ventas de eBay (extensión para Edge o Chrome en tu PC).
// Una vez por semana, a la hora que elijas, lee las ventas de las cartas que pide MiColector, despacio, con tu
// sesión normal de eBay. Cada búsqueda se hace dentro de una pestaña de ebay.com (fijada y en segundo plano); si Edge
// la duerme o la cierra, se vuelve a abrir y sigue. Si eBay pide captcha o iniciar sesión, se detiene y se apaga sola
// hasta que tú la vuelvas a encender. No se evade nada.
import { readOne } from "./runner.js";

const API = "https://micolector.vercel.app/api";
const DEFAULTS = { enabled: false, token: "", day: 2, hour: 13, limit: 60, lastRun: 0, status: null, running: false };
const MIN_GAP_MS = 20 * 60 * 60 * 1000; // nunca dos corridas en menos de 20 horas
// Página ligera de eBay para trabajar: no tiene scripts que recarguen la pestaña.
const WORK_URL = "https://www.ebay.com/robots.txt";

const get = () => chrome.storage.local.get(DEFAULTS);
const set = (v) => chrome.storage.local.set(v);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const schedule = () => chrome.alarms.create("revisar", { periodInMinutes: 30, delayInMinutes: 1 });
chrome.runtime.onInstalled.addListener(schedule);
chrome.runtime.onStartup.addListener(schedule);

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
  // Si el navegador se cerró a media corrida, se libera después de 3 horas.
  if (s.running && Date.now() - s.lastRun > 3 * 60 * 60 * 1000) {
    s.running = false;
    await set({ running: false });
  }
  // Si la PC estaba apagada a la hora elegida, corre en cuanto se pueda (una vez).
  if (s.enabled && !s.running && s.lastRun < lastSlot(s.day, s.hour) && Date.now() - s.lastRun > MIN_GAP_MS) run("programada");
});

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.type !== "correr") return;
  get().then((s) => {
    if (s.running) return reply({ ok: false, error: "Ya está corriendo." });
    if (!s.token) return reply({ ok: false, error: "Falta el token." });
    run("manual");
    reply({ ok: true });
  });
  return true;
});

/** Pestaña de trabajo viva: la reutiliza o la abre, y le pide a Edge que no la duerma. */
let workTab = null;
async function ensureTab() {
  if (workTab != null) {
    const t = await chrome.tabs.get(workTab).catch(() => null);
    if (t && !t.discarded && t.status === "complete" && t.url?.startsWith("https://www.ebay.com/")) return workTab;
    if (t) await chrome.tabs.remove(workTab).catch(() => {});
  }
  const tab = await chrome.tabs.create({ url: WORK_URL, active: false, pinned: true });
  workTab = tab.id;
  await chrome.tabs.update(tab.id, { autoDiscardable: false }).catch(() => {});
  await waitLoaded(tab.id);
  return workTab;
}

/** Una búsqueda; si la pestaña se perdió (dormida, recargada o cerrada), la reabre y reintenta hasta 3 veces. */
async function search(url) {
  let last;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const tabId = await ensureTab();
      const [res] = await chrome.scripting.executeScript({ target: { tabId }, func: readOne, args: [url] });
      if (res?.result) return res.result;
      last = new Error("la pestaña no respondió");
    } catch (e) {
      last = e;
    }
    workTab = null; // fuerza una pestaña nueva
    await sleep(3000);
  }
  throw last;
}

async function post(path, body) {
  const r = await fetch(API + path, { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify(body) });
  if (r.status === 401) throw new Error("el token no es correcto");
  if (!r.ok) throw new Error("MiColector respondió " + r.status);
}

async function run(kind) {
  const s = await get();
  const st = { kind, started: new Date().toISOString(), done: 0, total: 0, withSales: 0, empty: 0, stopped: null, finished: false };
  await set({ running: true, lastRun: Date.now(), status: st });
  chrome.action.setBadgeBackgroundColor({ color: "#B39DFF" });
  let blocked = false;
  try {
    const limit = Math.min(Math.max(Number(s.limit) || 60, 1), 600);
    const { items } = await (await fetch(`${API}/ebay/queue?limit=${limit}`)).json();
    st.total = items.length;
    await set({ status: { ...st } });
    // Cada carta de la fila es opaca: se regresa tal cual lo que la identifica (product_id, lang y grade si viene).
    const key = (it) => ({ product_id: it.product_id, lang: it.lang, ...(it.grade ? { grade: it.grade } : {}) });
    let batch = [];
    for (const [i, it] of items.entries()) {
      const r = await search(it.url);
      if (r.blocked) {
        batch.push({ ...key(it), blocked: true });
        blocked = true;
        st.stopped = r.blocked === "signin"
          ? "eBay pidió iniciar sesión. Entra a eBay en este navegador y vuelve a encender la extensión."
          : `eBay pidió verificación en la carta ${i + 1}. Me detuve; espera unos días antes de volver a encenderla.`;
        break;
      }
      if (r.cards.length) st.withSales++; else st.empty++;
      batch.push({ ...key(it), cards: r.cards });
      st.done = i + 1;
      // Guardar el avance también mantiene despierta la extensión durante la pausa.
      await set({ status: { ...st } });
      chrome.action.setBadgeText({ text: String(st.done) });
      if (batch.length >= 5) { await post("/ebay/results", { token: s.token, results: batch }); batch = []; }
      if (i < items.length - 1) await sleep(15000 + Math.random() * 10000);
    }
    if (batch.length) await post("/ebay/results", { token: s.token, results: batch });
  } catch (e) {
    st.stopped = st.stopped ?? "error: " + (e?.message ?? e);
  }
  st.finished = true;
  st.ended = new Date().toISOString();
  await set({ running: false, status: st, ...(blocked ? { enabled: false } : {}) });
  chrome.action.setBadgeText({ text: blocked ? "!" : "" });
  if (blocked) chrome.action.setBadgeBackgroundColor({ color: "#FF6F8E" });
  if (workTab != null) chrome.tabs.remove(workTab).catch(() => {});
  workTab = null;
}

function waitLoaded(tabId) {
  return new Promise((resolve) => {
    const t = setTimeout(done, 30000);
    function done() { clearTimeout(t); chrome.tabs.onUpdated.removeListener(on); resolve(); }
    function on(id, info) { if (id === tabId && info.status === "complete") done(); }
    chrome.tabs.onUpdated.addListener(on);
  });
}
