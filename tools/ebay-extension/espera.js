// Pestaña "Lista de espera" de la página de registro (versión 3.3).
// Dos partes: 1) lo que esta corrida tiene por escanear (eBay, sets y cartas de PriceCharting), marcado en vivo;
// 2) lo que MiColector tiene pedido bajo demanda (cartas en portafolios o fichas abiertas) y qué les falta, más lo que
// sigue en cada fila. La parte 2 se pide a MiColector (POST /espera, solo lee) cada minuto mientras ves la pestaña,
// cada 5 min si no, y después de cada envío. No escribe nada en el registro salvo las cartas nuevas pedidas.
import { API, log } from "./common.js";

const SECTIONS = [["ebay", "eBay (últimas ventas)"], ["pcSets", "PriceCharting · sets"], ["pcCards", "PriceCharting · PSA por carta"]];
const WHY = { portafolio: "Portafolio", abierta: "Abierta" };
const PC = { pendiente: "Falta leer PSA", "al-dia": "Al día", "sin-set": "Falta leer su set" };
const WHY_SET = { demanda: "cartas pedidas", nuevo: "nunca leídos", refresco: "actualizar", reintento: "reintentos" };
const WHY_CARD = { portafolio: "portafolio", abierta: "abiertas", popularidad: "popularidad" };
const esc = (x) => String(x ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const grade = (g) => (g ? g.toUpperCase().replace("PSA", "PSA ") : "suelta");
const ago = (iso) => {
  if (!iso) return "";
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  return m < 1 ? "ahora" : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} d`;
};

export function createWait({ get }) {
  const $ = (id) => document.getElementById(id);
  const run = { active: false, ebay: [], pcSets: [], pcCards: [], now: null };
  let snap = null, snapErr = "", loading = false, seen = null, fresh = new Set(), timer = null, soonT = null;
  const filter = { q: "", only: "pending" };

  function render() {
    const pane = $("waitPane");
    if (!pane) return;
    // Contador de la pestaña: lo que falta de esta corrida + cartas pedidas con algo pendiente.
    const left = SECTIONS.reduce((n, [k]) => n + run[k].filter((x) => !x.done).length, 0);
    const demand = (snap?.cards ?? []).filter(pendingCard).length;
    $("waitCount").textContent = String(left + demand);
    if (pane.hidden) return;
    $("waitRun").innerHTML = runHtml();
    $("waitDemand").innerHTML = demandHtml();
    $("waitQueues").innerHTML = queuesHtml();
    $("waitAt").textContent = loading ? "Actualizando…" : snapErr ? "⚠ " + snapErr : snap ? `Actualizado ${new Date(snap.at).toLocaleTimeString("es-MX")}` : "";
  }

  function runHtml() {
    if (!SECTIONS.some(([k]) => run[k].length)) return `<p class="muted">${run.active ? "Esperando a que MiColector diga qué toca…" : "No hay corrida. Al empezar una, aquí sale todo lo que va a escanear y se va marcando."}</p>`;
    return SECTIONS.filter(([k]) => run[k].length).map(([k, title]) => {
      const xs = run[k];
      const done = xs.filter((x) => x.done).length;
      const rows = xs.map((x, i) => {
        const cur = run.now?.[0] === k && run.now?.[1] === i && !x.done;
        const cls = x.done ? "done" : cur ? "cur" : "";
        if (filter.only === "pending" && x.done) return "";
        if (filter.q && !`${x.what} ${x.where} ${x.kind}`.toLowerCase().includes(filter.q)) return "";
        return `<tr class="${cls}"><td>${i + 1}</td><td>${cur ? "▶ " : ""}${esc(x.what)}</td><td>${esc(x.where)}</td><td>${esc(x.kind)}</td><td>${esc(x.status ?? (cur ? "en curso" : "en espera"))}</td></tr>`;
      }).join("");
      return `<h3>${title}: ${done} de ${xs.length} listos · faltan ${xs.length - done}</h3>` +
        `<div class="bar"><div style="width:${Math.round((done / xs.length) * 100)}%"></div></div>` +
        (rows ? `<table class="wt"><tr><th>#</th><th>Qué</th><th>Dónde</th><th>Busca</th><th>Estado</th></tr>${rows}</table>` : `<p class="muted">Nada que mostrar con este filtro.</p>`);
    }).join("");
  }

  const pendingCard = (c) => c.ebay.length || c.pc !== "al-dia";
  function demandHtml() {
    if (!snap) return `<p class="muted">${snapErr || "Cargando lo pedido en MiColector…"}</p>`;
    const cards = snap.cards.filter((c) => (filter.only !== "pending" || pendingCard(c)) &&
      (!filter.q || `${c.name} ${c.number} ${c.set_name} ${c.game}`.toLowerCase().includes(filter.q)));
    const nPort = snap.cards.filter((c) => c.why === "portafolio").length;
    const head = `<p class="muted">${snap.cards.length}${snap.cards.length >= 300 ? "+" : ""} cartas pedidas (${nPort} de portafolios, ${snap.cards.length - nPort} abiertas en los últimos 60 días) · ` +
      `${snap.cards.filter(pendingCard).length} con algo pendiente · ${fresh.size} nuevas desde que abriste esta página.</p>`;
    if (!cards.length) return head + `<p class="muted">Nada pendiente con este filtro.</p>`;
    const rows = cards.slice(0, 300).map((c) => `<tr class="${fresh.has(c.product_id) ? "new" : ""}">` +
      `<td>${fresh.has(c.product_id) ? '<span class="tag">NUEVA</span> ' : ""}${esc(c.name)}${c.number ? " " + esc(c.number) : ""}</td>` +
      `<td>${esc(c.set_name)} · ${esc(c.game)}</td><td>${WHY[c.why]}${c.asked_at ? " · " + ago(c.asked_at) : ""}</td>` +
      `<td class="${c.ebay.length ? "pend" : "okc"}">${c.ebay.length ? c.ebay.map(grade).join(", ") : "Al día"}</td>` +
      `<td class="${c.pc === "al-dia" ? "okc" : "pend"}">${PC[c.pc]}</td></tr>`).join("");
    return head + `<table class="wt"><tr><th>Carta</th><th>Set · juego</th><th>Por qué</th><th>eBay falta</th><th>PriceCharting</th></tr>${rows}</table>`;
  }

  function queuesHtml() {
    if (!snap) return "";
    const eb = { demand: {}, fill: {} };
    for (const r of snap.ebay) eb[r.demand ? "demand" : "fill"][r.grade] = r.n;
    const ebLine = (o) => ["", "psa10", "psa9"].map((g) => `${o[g] ?? 0} ${grade(g)}`).join(" · ");
    const list = (o, names) => Object.entries(o).map(([k, n]) => `${n} ${names[k] ?? k}`).join(" · ") || "nada";
    const sets = snap.pcSets.next.map((x) => `<tr><td>${esc(x.slug)}</td><td>${esc(x.game)} (${x.lang === "jp" ? "JP" : "EN"})</td><td>${x.price ? "precio suelto" : "empate para PSA"}</td><td>${WHY_SET[x.why] ?? x.why}${x.demand ? ` (${x.demand})` : ""}</td></tr>`).join("");
    const cards = snap.pcCards.next.map((x) => `<tr><td>${esc(x.name)}</td><td>${esc(x.set_name)} · ${esc(x.game)}</td><td>${WHY_CARD[x.why] ?? x.why}</td></tr>`).join("");
    return `<p><b>eBay</b> · bajo demanda: ${ebLine(eb.demand)}<br><span class="muted">relleno por popularidad (ya en la fila): ${ebLine(eb.fill)}</span></p>` +
      `<p><b>PriceCharting · sets</b>: ${snap.pcSets.total}${snap.pcSets.capped ? "+" : ""} por leer (${list(snap.pcSets.byWhy, WHY_SET)})</p>` +
      (sets ? `<details><summary>Siguientes ${snap.pcSets.next.length} sets</summary><table class="wt"><tr><th>Set</th><th>Juego</th><th>Para</th><th>Por qué</th></tr>${sets}</table></details>` : "") +
      `<p><b>PriceCharting · PSA por carta</b>: ${snap.pcCards.total}${snap.pcCards.capped ? "+" : ""} por leer (${list(snap.pcCards.byWhy, WHY_CARD)})</p>` +
      (cards ? `<details><summary>Siguientes ${snap.pcCards.next.length} cartas</summary><table class="wt"><tr><th>Carta</th><th>Set · juego</th><th>Por qué</th></tr>${cards}</table></details>` : "");
  }

  async function refresh() {
    clearTimeout(timer);
    const s = await get();
    if (!s.token) { snapErr = "Falta el token en la ventanita."; render(); return schedule(); }
    loading = true; render();
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 45000);
      const r = await fetch(API + "/espera", { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify({ token: s.token }), signal: ctl.signal, cache: "no-store" });
      clearTimeout(t);
      if (r.status === 404) throw new Error("MiColector aún no tiene la lista de espera (falta publicar el PR 100).");
      if (r.status === 401) throw new Error("MiColector dice que el token no es correcto.");
      if (!r.ok) throw new Error(`MiColector respondió ${r.status}.`);
      const next = await r.json();
      // Cartas pedidas que no estaban la vez pasada: se marcan como NUEVAS y se anotan en el registro.
      if (seen) {
        const added = next.cards.filter((c) => !seen.has(c.product_id));
        for (const c of added) fresh.add(c.product_id);
        if (added.length) log("info", "sys", `Lista de espera: ${added.length} carta${added.length > 1 ? "s" : ""} pedida${added.length > 1 ? "s" : ""} nueva${added.length > 1 ? "s" : ""}: ` +
          added.slice(0, 8).map((c) => `${c.name} (${c.set_name}, ${WHY[c.why].toLowerCase()})`).join(", ") + (added.length > 8 ? "…" : ""));
      }
      seen = new Set(next.cards.map((c) => c.product_id));
      snap = next;
      snapErr = "";
    } catch (e) {
      snapErr = e?.name === "AbortError" ? "MiColector tardó más de 45 s." : e.message;
    }
    loading = false;
    render();
    schedule();
  }
  function schedule() {
    clearTimeout(timer);
    const visible = !$("waitPane")?.hidden && document.visibilityState === "visible";
    timer = setTimeout(refresh, visible ? 60000 : 300000);
  }

  // Filtros de la pestaña.
  queueMicrotask(() => {
    $("waitSearch")?.addEventListener("input", (e) => { filter.q = e.target.value.trim().toLowerCase(); render(); });
    for (const b of document.querySelectorAll("[data-wait-only]")) b.addEventListener("click", () => {
      filter.only = b.dataset.waitOnly;
      for (const x of document.querySelectorAll("[data-wait-only]")) x.classList.toggle("sel", x === b);
      render();
    });
    $("waitRefresh")?.addEventListener("click", refresh);
    document.addEventListener("visibilitychange", schedule);
    refresh();
  });

  return {
    render, refresh, schedule,
    start() { run.active = true; for (const [k] of SECTIONS) run[k] = []; run.now = null; render(); },
    end() { run.active = false; run.now = null; render(); wait_soon(); },
    plan(k, items) { run[k] = items.map((x) => ({ ...x, done: false, status: null })); render(); },
    mark(k, i, status) {
      const x = run[k][i];
      if (!x) return;
      const busy = status === "buscando" || status === "leyendo";
      x.status = busy ? "en curso" : status;
      x.done = !busy;
      run.now = busy ? [k, i] : null;
      render();
    },
    soon: () => wait_soon(),
  };
  function wait_soon() { clearTimeout(soonT); soonT = setTimeout(refresh, 8000); }
}
