const $ = (id) => document.getElementById(id);
const DEFAULTS = { enabled: false, token: "", day: 2, hour: 13, limit: 60, lastRun: 0, status: null, running: false,
  pc: true, pcLimit: 40, pcStatus: null };
for (let h = 0; h < 24; h++) $("hour").add(new Option(`${String(h).padStart(2, "0")}:00`, h));

const when = (iso) => (iso ? new Date(iso).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" }) : "");

function renderPc(s) {
  const st = s.pcStatus;
  if (!st) return;
  const lines = [!st.finished ? `PriceCharting: corriendo… ${st.sets ?? 0} de ${st.total || "?"} sets` : `PriceCharting: ${when(st.ended || st.started)}`];
  if (st.finished) lines.push(`${st.sets ?? 0} de ${st.total ?? 0} sets · ${st.rows ?? 0} cartas leídas · ${st.matched ?? 0} empatadas · ${st.priced ?? 0} con precio` +
    (st.capped ? ` · ${st.capped} normales con precio de alterna (no se usaron)` : ""));
  if (st.failed) lines.push(`⚠ ${st.failed} sets no se pudieron subir (${st.lastError ?? "sin respuesta"}); se reintentan la próxima vez.`);
  if (st.stopped) lines.push("⚠ " + st.stopped);
  $("pcStatus").textContent = lines.join("\n");
}

function render(s) {
  renderPc(s);
  const st = s.status;
  if (!st) return;
  const lines = [s.running && !st.finished ? `Corriendo… ${st.done ?? 0} de ${st.total || "?"} cartas` : `Última corrida: ${when(st.ended || st.started)}`];
  if (!s.running || st.finished) lines.push(`${st.done ?? 0} de ${st.total ?? 0} cartas · ${st.withSales ?? 0} con ventas · ${st.empty ?? 0} sin ventas`);
  if (st.stopped) lines.push("⚠ " + st.stopped);
  $("status").textContent = lines.join("\n");
}

chrome.storage.local.get(DEFAULTS).then((s) => {
  $("enabled").checked = s.enabled;
  $("token").value = s.token;
  $("day").value = s.day;
  $("hour").value = s.hour;
  $("limit").value = s.limit;
  $("pc").checked = s.pc;
  $("pcLimit").value = s.pcLimit;
  render(s);
});
chrome.storage.onChanged.addListener(() => chrome.storage.local.get(DEFAULTS).then(render));

async function save() {
  const limit = Math.min(Math.max(Number($("limit").value) || 60, 1), 600);
  const pcLimit = Math.min(Math.max(Number($("pcLimit").value) || 40, 1), 300);
  await chrome.storage.local.set({
    enabled: $("enabled").checked, token: $("token").value.trim(), day: Number($("day").value), hour: Number($("hour").value), limit,
    pc: $("pc").checked, pcLimit,
  });
  $("limit").value = limit;
  $("pcLimit").value = pcLimit;
  $("msg").textContent = "Guardado.";
}
$("save").onclick = save;

const start = (only) => async () => {
  await save();
  const r = await chrome.runtime.sendMessage({ type: "correr", only });
  $("msg").textContent = r?.ok ? "Empezó. Puedes cerrar esta ventana; sigue en segundo plano." : r?.error ?? "No se pudo empezar.";
};
$("run").onclick = start();
$("runPc").onclick = start("pc");
