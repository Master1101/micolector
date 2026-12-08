// Lo que comparten la ventanita, el fondo y la página de registro: ajustes, candado de corrida y registro.
export const API = "https://micolector.ogcmaster11.workers.dev/api";
export const DEFAULTS = {
  enabled: false, token: "", day: 2, hour: 13, freq: "week",
  limit: 60, pc: true, pcLimit: 40, pcCardLimit: 150,
  gapMin: 15, gapMax: 25, restEvery: 50, restMin: 5,
  lastRun: 0, status: null, pcStatus: null, run: null,
  pendingEbay: [], pendingPc: [],
};
export const LIMITS = { limit: [1, 600], pcLimit: [1, 300], pcCardLimit: [0, 600], gapMin: [8, 120], gapMax: [10, 180], restEvery: [0, 600], restMin: [1, 120] };
export const get = () => chrome.storage.local.get(DEFAULTS);
export const set = (v) => chrome.storage.local.set(v);

/** La página de registro late cada 20 s; si dejó de latir 5 min (se cerró), la corrida ya no cuenta como viva. */
export const STALE_MS = 5 * 60 * 1000;
export const isRunning = (s) => !!s.run && Date.now() - (s.run.heartbeat ?? 0) < STALE_MS;

// ---------- Registro ----------
// Cada línea: { n, t, lvl: info|ok|warn|error|req, src: sys|ebay|pc|api, msg, d? }. Se guardan las últimas LOG_MAX.
export const LOG_MAX = 5000;
let queue = [];
let timer = null;
let seq = 0;
let chain = Promise.resolve();
const clip = (x, n = 3000) => (x.length > n ? x.slice(0, n) + `… (+${x.length - n} caracteres)` : x);

export function log(lvl, src, msg, detail) {
  const e = { n: Date.now() * 1000 + (seq++ % 1000), t: Date.now(), lvl, src, msg };
  if (detail !== undefined && detail !== null && detail !== "") {
    e.d = clip(typeof detail === "string" ? detail : detail instanceof Error ? `${detail.name}: ${detail.message}\n${detail.stack ?? ""}` : JSON.stringify(detail, null, 1));
  }
  (lvl === "error" ? console.error : lvl === "warn" ? console.warn : console.log)(`[${src}] ${msg}`, e.d ?? "");
  queue.push(e);
  if (!timer) timer = setTimeout(flushLog, 700);
  return e;
}

export function flushLog() {
  clearTimeout(timer);
  timer = null;
  if (!queue.length) return chain;
  const q = queue;
  queue = [];
  chain = chain.then(async () => {
    const { log: old } = await chrome.storage.local.get({ log: [] });
    await chrome.storage.local.set({ log: old.concat(q).slice(-LOG_MAX) });
  }).catch((e) => console.error("no pude guardar el registro", e));
  return chain;
}

/** Abre la página de registro (o la enfoca) y, si se pide, arranca una corrida en ella. */
export async function openLog({ run, kind = "manual", active = true } = {}) {
  const base = chrome.runtime.getURL("registro.html");
  const url = run ? `${base}?run=${run}&kind=${kind}&at=${Date.now()}` : base;
  const [tab] = await chrome.tabs.query({ url: base + "*" });
  if (tab) {
    if (run) await chrome.runtime.sendMessage({ type: "start", run, kind }).catch(() => chrome.tabs.update(tab.id, { url }));
    if (active) await chrome.tabs.update(tab.id, { active: true });
    return tab;
  }
  return chrome.tabs.create({ url, active, pinned: !active });
}
