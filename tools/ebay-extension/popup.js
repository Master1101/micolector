const $ = (id) => document.getElementById(id);
const DEFAULTS = { enabled: false, token: "", day: 2, hour: 13, limit: 60, lastRun: 0, status: null, running: false };
for (let h = 0; h < 24; h++) $("hour").add(new Option(`${String(h).padStart(2, "0")}:00`, h));

function render(s) {
  const st = s.status;
  if (!st) return;
  const when = (iso) => (iso ? new Date(iso).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" }) : "");
  const lines = [s.running ? `Corriendo… ${st.done ?? 0} de ${st.total || "?"} cartas` : `Última corrida: ${when(st.ended || st.started)}`];
  if (!s.running) lines.push(`${st.done ?? 0} de ${st.total ?? 0} cartas · ${st.withSales ?? 0} con ventas · ${st.empty ?? 0} sin ventas`);
  if (st.stopped) lines.push("⚠ " + st.stopped);
  $("status").textContent = lines.join("\n");
}

chrome.storage.local.get(DEFAULTS).then((s) => {
  $("enabled").checked = s.enabled;
  $("token").value = s.token;
  $("day").value = s.day;
  $("hour").value = s.hour;
  $("limit").value = s.limit;
  render(s);
});
chrome.storage.onChanged.addListener(() => chrome.storage.local.get(DEFAULTS).then(render));

async function save() {
  const limit = Math.min(Math.max(Number($("limit").value) || 60, 1), 120);
  await chrome.storage.local.set({
    enabled: $("enabled").checked, token: $("token").value.trim(), day: Number($("day").value), hour: Number($("hour").value), limit,
  });
  $("limit").value = limit;
  $("msg").textContent = "Guardado.";
}
$("save").onclick = save;

$("run").onclick = async () => {
  await save();
  const r = await chrome.runtime.sendMessage({ type: "correr" });
  $("msg").textContent = r?.ok ? "Empezó. Puedes cerrar esta ventana; sigue en segundo plano." : r?.error ?? "No se pudo empezar.";
};
