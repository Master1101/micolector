import { DEFAULTS, LIMITS, get, isRunning, openLog } from "./common.js";

const $ = (id) => document.getElementById(id);
for (let h = 0; h < 24; h++) $("hour").add(new Option(`${String(h).padStart(2, "0")}:00`, h));
const NUMS = ["limit", "gapMin", "gapMax", "restEvery", "restMin"];
const when = (iso) => (iso ? new Date(iso).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" }) : "");

function render(s) {
  const lines = [];
  if (isRunning(s)) lines.push("▶ Corriendo ahora (ábrelo en el registro).");
  const st = s.status;
  if (st) lines.push(`eBay ${st.finished ? when(st.ended) : "en curso"}: ${st.done ?? 0}/${st.total ?? 0} cartas · ${st.withSales ?? 0} con ventas · ${st.failed ?? 0} fallidas`);
  if (st?.stopped) lines.push("⚠ " + st.stopped);
  const pc = s.pcStatus;
  if (pc) lines.push(`PriceCharting ${pc.finished ? when(pc.ended) : "en curso"}: ${pc.sets ?? 0}/${pc.total ?? 0} sets · ${pc.priced ?? 0} con precio · ${pc.cards ?? 0}/${pc.cardsTotal ?? 0} cartas PSA`);
  if (pc?.stopped) lines.push("⚠ " + pc.stopped);
  $("status").textContent = lines.join("\n") || "Sin corridas todavía.";
}

get().then((s) => {
  $("enabled").checked = s.enabled;
  $("token").value = s.token;
  $("freq").value = s.freq;
  $("day").value = s.day;
  $("hour").value = s.hour;
  for (const k of NUMS) $(k).value = s[k];
  $("day").disabled = s.freq === "day";
  render(s);
});
chrome.storage.onChanged.addListener(() => get().then(render));
$("freq").onchange = () => ($("day").disabled = $("freq").value === "day");

async function save() {
  const v = { enabled: $("enabled").checked, token: $("token").value.trim(), freq: $("freq").value, day: Number($("day").value), hour: Number($("hour").value) };
  for (const k of NUMS) {
    const [lo, hi] = LIMITS[k];
    const n = Number($(k).value);
    v[k] = Math.min(Math.max(Number.isFinite(n) && $(k).value !== "" ? Math.round(n) : DEFAULTS[k], lo), hi);
    $(k).value = v[k];
  }
  if (v.gapMax < v.gapMin) { v.gapMax = v.gapMin; $("gapMax").value = v.gapMax; }
  await chrome.storage.local.set(v);
  $("msg").textContent = "Guardado.";
}
$("save").onclick = save;
$("openLog").onclick = () => openLog();

const start = async () => {
  await save();
  const r = await chrome.runtime.sendMessage({ type: "correr", only: "all" });
  $("msg").textContent = r?.ok ? "Empezó en la página de registro. Déjala abierta (puede estar en segundo plano)." : r?.error ?? "No se pudo empezar.";
};
$("run").onclick = start;
