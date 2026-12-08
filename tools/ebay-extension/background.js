// MiColector · Ventas de eBay y PriceCharting (extensión para Edge o Chrome en tu PC).
// Desde la versión 2 el trabajo lo hace la página de registro (registro.html), que se queda abierta en una pestaña:
// ahí se ve cada búsqueda, cada envío y cada error. Este fondo solo revisa cada 30 min si toca correr y la abre.
// Si eBay pide captcha o iniciar sesión, la corrida se detiene y la extensión se apaga sola. No se evade nada.
import { get, set, isRunning, log, flushLog, openLog } from "./common.js";

const MIN_GAP_MS = 20 * 60 * 60 * 1000; // nunca dos corridas en menos de 20 horas

const alarm = () => chrome.alarms.create("revisar", { periodInMinutes: 30, delayInMinutes: 1 });
chrome.runtime.onInstalled.addListener((d) => { alarm(); log("info", "sys", `Extensión ${d.reason === "update" ? "actualizada" : "instalada"} (v${chrome.runtime.getManifest().version}).`); flushLog(); });
chrome.runtime.onStartup.addListener(alarm);

/** Último momento programado que ya pasó: diario a la hora elegida, o semanal el día y hora elegidos. */
function lastSlot(freq, day, hour, now = new Date()) {
  const d = new Date(now);
  d.setHours(hour, 0, 0, 0);
  if (freq === "day") {
    if (d > now) d.setDate(d.getDate() - 1);
    return d.getTime();
  }
  d.setDate(d.getDate() - ((d.getDay() - day + 7) % 7));
  if (d > now) d.setDate(d.getDate() - 7);
  return d.getTime();
}

chrome.alarms.onAlarm.addListener(async (a) => {
  if (a.name !== "revisar") return;
  const s = await get();
  if (s.run && !isRunning(s)) {
    log("warn", "sys", "La corrida anterior dejó de dar señales (¿se cerró la pestaña de registro?). La libero.", s.run);
    await set({ run: null });
    s.run = null;
  }
  if (s.enabled && !s.run && s.token && s.lastRun < lastSlot(s.freq, s.day, s.hour) && Date.now() - s.lastRun > MIN_GAP_MS) {
    log("info", "sys", "Toca la corrida programada: abro la página de registro en segundo plano.");
    await openLog({ run: "all", kind: "programada", active: false });
  }
  await flushLog();
});

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.type !== "correr") return;
  get().then(async (s) => {
    if (isRunning(s)) return reply({ ok: false, error: "Ya está corriendo (mira la página de registro)." });
    if (!s.token) return reply({ ok: false, error: "Falta el token." });
    if (msg.only === "pc" && !s.pc) return reply({ ok: false, error: "PriceCharting está apagado." });
    await openLog({ run: msg.only ?? "all", kind: "manual", active: true });
    reply({ ok: true });
  });
  return true;
});
