// Página de registro y motor del recorrido unificado 4.0.
// 3.5: cada corrida va en dos vueltas. 1ª "bajo demanda": sets de PriceCharting con cartas de portafolios / fichas
// abiertas, su PSA 10 / PSA 9 carta por carta, y sus ventas de eBay. 2ª "resto": lo pendiente del sitio (relleno por
// popularidad, sets nuevos o por actualizar). Los topes de la ventanita son para toda la corrida (las dos vueltas).
// Corre aquí, en una pestaña propia de la extensión, en vez de dentro de la pestaña de eBay: así no depende de que el
// fondo de la extensión siga despierto (Edge/Chrome lo duermen a los pocos minutos y por eso las corridas se quedaban
// a medias o "Ya está corriendo" para siempre). Cada búsqueda se hace con un fetch corto dentro de una pestaña de
// ebay.com / pricecharting.com (tu sesión normal) y el resultado se lee aquí. Todo queda en el registro.
// Si eBay o PriceCharting piden captcha, verificación o sesión, se detiene y lo anota. No se evade nada.
import { API, DEFAULTS, LIMITS, LOG_MAX, get, set, isRunning, log, flushLog } from "./common.js";
import { createWait } from "./espera.js";

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const short = (u) => { try { const x = new URL(u, "https://x"); return decodeURIComponent(x.pathname + (x.search.length > 90 ? x.search.slice(0, 90) + "…" : x.search)); } catch { return String(u); } };
const kb = (n) => (n == null ? "?" : n > 1024 ? (n / 1024).toFixed(0) + " KB" : n + " B");
const hhmm = (t) => new Date(t).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

class Stop extends Error {}
class Blocked extends Error {}
class TokenError extends Error {}

let runId = null;
let stopFlag = false;
let stopWake = null;
let stopped = new Promise((r) => (stopWake = r));
const resetStop = () => { stopFlag = false; stopped = new Promise((r) => (stopWake = r)); };
class Timeout extends Error {}
/**
 * Espera una promesa con tiempo límite, y la corta al instante si tocas Detener. Así ninguna pestaña colgada
 * (Edge a veces congela pestañas en segundo plano) puede dejar la corrida trabada para siempre.
 */
function guard(promise, ms, what) {
  let t;
  return Promise.race([
    promise,
    new Promise((_, rej) => (t = setTimeout(() => rej(new Timeout(`${what}: no respondió en ${Math.round(ms / 1000)} s`)), ms))),
    stopped.then(() => { throw new Stop(); }),
  ]).finally(() => clearTimeout(t));
}
let cfg = null;
/** Cuánto lleva la corrida en cada fila (las dos vueltas comparten el tope de la ventanita). */
let used = { ebay: 0, pcSets: 0, pcCards: 0 };
const DEMAND_CARD = new Set(["portafolio", "abierta"]);
const PHASE_TXT = { demanda: "1ª vuelta · bajo demanda (portafolios y fichas abiertas)", resto: "2ª vuelta · lo pendiente del sitio" };
const wait = createWait({ get });
let lastActivity = Date.now();
const opened = new Set();

// ====================== Interfaz ======================
const filters = { lvl: "all", q: "" };
let lastN = 0;
let shown = 0;

function row(e) {
  const div = document.createElement("div");
  div.className = `l ${e.lvl} s-${e.src}`;
  div.dataset.lvl = e.lvl;
  const head = document.createElement("div");
  head.innerHTML = `<span class="t"></span><span class="src"></span><span class="m"></span>`;
  head.querySelector(".t").textContent = new Date(e.t).toLocaleString("es-MX", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  head.querySelector(".src").textContent = { sys: "SIS", ebay: "EBAY", pc: "PC", api: "API" }[e.src] ?? e.src;
  head.querySelector(".m").textContent = e.msg;
  div.append(head);
  if (e.d) {
    const pre = document.createElement("pre");
    pre.textContent = e.d;
    pre.hidden = e.lvl !== "error";
    head.classList.add("has-d");
    head.onclick = () => (pre.hidden = !pre.hidden);
    div.append(pre);
  }
  return div;
}
function visible(div) {
  const l = div.dataset.lvl;
  if (filters.lvl === "problems" && l !== "warn" && l !== "error") return false;
  if (filters.lvl === "req" && l !== "req") return false;
  if (filters.lvl === "noreq" && l === "req") return false;
  if (filters.q && !div.textContent.toLowerCase().includes(filters.q)) return false;
  return true;
}
function appendLog(entries) {
  const box = $("log");
  const stick = $("follow").checked;
  for (const e of entries) {
    if (e.n <= lastN) continue;
    lastN = e.n;
    lastActivity = Date.now();
    const d = row(e);
    d.hidden = !visible(d);
    box.append(d);
    shown++;
    if (e.lvl === "error") $("errCount").textContent = String(Number($("errCount").textContent) + 1);
    if (e.lvl === "warn") $("warnCount").textContent = String(Number($("warnCount").textContent) + 1);
  }
  while (shown > LOG_MAX) { box.firstChild?.remove(); shown--; }
  if (stick) box.scrollTop = box.scrollHeight;
}
function refilter() { for (const d of $("log").children) d.hidden = !visible(d); }

function renderStatus(s) {
  const r = s.run;
  const live = isRunning(s);
  $("state").textContent = live ? `Corriendo (${r.what === "pc" ? "solo PriceCharting" : r.what === "ebay" ? "solo eBay" : "eBay + PriceCharting"}, ${r.kind}) desde ${hhmm(r.started)}` : "Sin correr";
  $("state").className = live ? "pill on" : "pill";
  $("stop").disabled = !s.run;
  $("runAll").disabled = live;
  const st = s.status;
  if (st) {
    const pct = st.total ? Math.round((st.done / st.total) * 100) : 0;
    $("ebBar").style.width = pct + "%";
    $("ebText").textContent = (st.phase ? `[${st.phase === "demanda" ? "bajo demanda" : "resto del sitio"}] ` : "") + `${st.done ?? 0} de ${st.total ?? 0} cartas (${pct}%) · ${st.withSales ?? 0} con ventas · ${st.empty ?? 0} sin ventas · ${st.failed ?? 0} fallidas · ${st.sent ?? 0} subidas` +
      (st.unsent ? ` · ${st.unsent} sin subir (se reintentan)` : "") + (st.finished ? ` · terminó ${new Date(st.ended).toLocaleString("es-MX")}` : "");
    $("ebStop").textContent = st.stopped ? "⚠ " + st.stopped : "";
    renderGrades(st);
  }
  const pc = s.pcStatus;
  if (pc) {
    const pct = pc.total ? Math.round((pc.sets / pc.total) * 100) : 0;
    $("pcBar").style.width = pct + "%";
    $("pcText").textContent = (pc.phase ? `[${pc.phase === "demanda" ? "bajo demanda" : "resto del sitio"}] ` : "") + `${pc.sets ?? 0} de ${pc.total ?? 0} sets (${pct}%) · ${pc.rows ?? 0} cartas leídas · ${pc.matched ?? 0} empatadas · ${pc.priced ?? 0} con precio · ${pc.failed ?? 0} fallidos` +
      ` · PSA: ${pc.cards ?? 0} de ${pc.cardsTotal ?? 0} cartas, ${pc.graded ?? 0} con precio` +
      (pc.finished ? ` · terminó ${new Date(pc.ended).toLocaleString("es-MX")}` : "");
    $("pcStop").textContent = pc.stopped ? "⚠ " + pc.stopped : "";
  } else {
    $("pcBar").style.width = "0%";
    $("pcText").textContent = "eBay raw, PSA 10/9 y PriceCharting japonés cuando la carta tiene ficha enlazada.";
    $("pcStop").textContent = "";
  }
  $("pending").textContent = (s.pendingEbay?.length || s.pendingPc?.length)
    ? `Guardado para reintentar: ${s.pendingEbay.length} cartas de eBay, ${s.pendingPc.length} sets de PriceCharting.` : "";
}

function renderUpdated(items) {
  const host = $("updatedList");
  if (!host) return;
  $("updatedCount").textContent = String(items.length);
  $("updatedAt").textContent = items.length ? items.length + " cartas guardadas · última: " + new Date(items[0].at).toLocaleString("es-MX") : "Las cartas aparecen aquí al terminar sus búsquedas y guardar los precios.";
  host.replaceChildren();
  if (!items.length) { host.textContent = "Todavía no hay cartas actualizadas en esta PC."; return; }
  const table = document.createElement("table");
  table.className = "wt";
  table.innerHTML = "<tr><th>Actualizada</th><th>Carta</th><th>Set</th><th>Motivo</th><th>Datos guardados</th></tr>";
  for (const item of items) {
    const tr = document.createElement("tr");
    for (const value of [new Date(item.at).toLocaleString("es-MX"), item.name, item.set_name, item.why, item.saved]) {
      const td = document.createElement("td"); td.textContent = value ?? ""; tr.append(td);
    }
    table.append(tr);
  }
  host.append(table);
}

const GRADES = [["", "General (sueltas)"], ["psa10", "PSA 10"], ["psa9", "PSA 9"]];
function renderGrades(st) {
  const g = st.grades;
  if (!g) return;
  const lines = GRADES.map(([k, label]) => {
    const x = g[k] ?? { due: 0, done: 0, priced: 0 };
    const left = Math.max(x.due - x.done, 0);
    return `<tr><td>${label}</td><td>${x.due}${st.queueCapped ? "+" : ""}</td><td>${x.done}</td><td class="okc">${x.priced}</td><td>${left}${st.queueCapped ? "+" : ""}</td></tr>`;
  });
  const other = Object.entries(g).filter(([k]) => !GRADES.some(([gk]) => gk === k)).reduce((a, [, x]) => a + x.due, 0);
  $("grades").innerHTML = `<tr><th>Fila de eBay</th><th>Faltan al empezar</th><th>Revisadas</th><th>Con precio</th><th>Siguen faltando</th></tr>` + lines.join("") +
    (other ? `<tr><td colspan="5" class="muted">Otros grados PSA en la fila: ${other}</td></tr>` : "");
  $("gradesNote").textContent = st.queueCapped
    ? `"Faltan" cuenta las primeras ${st.queueSize} de la fila (la API da máximo 600); hay más detrás.`
    : `"Faltan" = cartas que MiColector tenía pendientes de precio de eBay al empezar (${new Date(st.queueAt ?? st.started).toLocaleString("es-MX")}).`;
}

function setCountdown(text) { $("countdown").textContent = text; }

// ====================== Utilidades de red ======================
/** Se inyecta en la pestaña de eBay / PriceCharting: un fetch con tu sesión y tiempo límite. Debe ser autocontenida. */
function pageFetch(url, init, timeoutMs) {
  const ctl = new AbortController();
  const t0 = performance.now();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  return fetch(url, { credentials: "include", ...init, signal: ctl.signal })
    .then(async (r) => ({ ok: true, status: r.status, url: r.url, redirected: r.redirected, html: await r.text(), ms: Math.round(performance.now() - t0) }))
    .catch((e) => ({ ok: false, error: e?.name === "AbortError" ? `tiempo agotado (${timeoutMs / 1000} s)` : `${e?.name ?? "Error"}: ${e?.message ?? e}`, ms: Math.round(performance.now() - t0) }))
    .finally(() => clearTimeout(timer));
}

function waitLoaded(tabId, ms = 45000) {
  return new Promise((resolve) => {
    const t = setTimeout(() => done(false), ms);
    function done(ok) { clearTimeout(t); chrome.tabs.onUpdated.removeListener(on); resolve(ok); }
    function on(id, info) { if (id === tabId && info.status === "complete") done(true); }
    chrome.tabs.onUpdated.addListener(on);
    chrome.tabs.get(tabId).then((tab) => tab.status === "complete" && done(true)).catch(() => done(false));
  });
}

/** Pestaña de trabajo (eBay o PriceCharting): la abre fijada y en segundo plano, y la vuelve a abrir si se cerró. */
class SiteTab {
  constructor(src, name, home) { Object.assign(this, { src, name, home, id: null }); }
  async ensure() {
    if (this.id != null) {
      try {
        const t = await guard(chrome.tabs.get(this.id), 15000, "revisar la pestaña");
        if (t.discarded || t.frozen) { log("warn", this.src, `El navegador durmió/congeló la pestaña de ${this.name}; la recargo.`); await guard(chrome.tabs.reload(this.id), 15000, "recargar"); await waitLoaded(this.id); }
        return this.id;
      } catch (e) {
        if (e instanceof Stop) throw e;
        log("warn", this.src, `La pestaña de ${this.name} se cerró o no responde; abro otra.`, e?.message);
        await this.reset();
      }
    }
    log("info", this.src, `Abro una pestaña de ${this.name} en segundo plano (${this.home}).`);
    const t = await guard(chrome.tabs.create({ url: this.home, active: false, pinned: true }), 15000, "abrir pestaña");
    this.id = t.id;
    opened.add(t.id);
    chrome.tabs.update(t.id, { autoDiscardable: false }).catch(() => {});
    const ok = await guard(waitLoaded(t.id), 60000, "cargar pestaña").catch((e) => { if (e instanceof Stop) throw e; return false; });
    const now = await chrome.tabs.get(t.id).catch(() => null);
    log(ok ? "info" : "warn", this.src, ok ? `Pestaña de ${this.name} lista: ${now?.url ?? "?"}` : `La pestaña de ${this.name} tardó más de 45 s en cargar; sigo de todos modos.`);
    return this.id;
  }
  async reset() {
    const id = this.id;
    this.id = null;
    if (id != null) { opened.delete(id); await Promise.race([chrome.tabs.remove(id).catch(() => {}), sleep(5000)]); }
  }
  async close() { await this.reset(); }
}

/**
 * Un fetch dentro de la pestaña del sitio, con reintentos para fallas de red, tiempo agotado y errores 5xx (no 503
 * de PriceCharting: ese suele ser su verificación). Regresa la respuesta; quien llama decide si es bloqueo.
 */
async function fetchSite(site, url, init = {}, { tries = 4, blockStatuses = [403, 429] } = {}) {
  let last = "";
  for (let attempt = 1; attempt <= tries; attempt++) {
    if (stopFlag) throw new Stop();
    let res;
    try {
      const id = await site.ensure();
      const [r] = await guard(chrome.scripting.executeScript({ target: { tabId: id }, func: pageFetch, args: [url, init, 45000] }), 75000, `la pestaña de ${site.name}`);
      res = r?.result ?? { ok: false, error: "la pestaña no devolvió nada (¿navegó a otra página?)", tab: true };
    } catch (e) {
      if (e instanceof Stop) throw e;
      res = { ok: false, error: (e instanceof Timeout ? "la pestaña se colgó (" : "no pude usar la pestaña (") + (e?.message ?? e) + "); la cierro y abro otra", tab: true };
    }
    const method = init.method ?? "GET";
    if (res.ok) {
      log("req", site.src, `${method} ${short(url)} → ${res.status} · ${res.ms} ms · ${kb(res.html.length)}${res.redirected ? " · redirigido a " + short(res.url) : ""}${attempt > 1 ? ` · intento ${attempt}` : ""}`);
      if (res.status < 500 || blockStatuses.includes(res.status)) return res;
      last = `respondió ${res.status}`;
    } else {
      log("warn", site.src, `${method} ${short(url)} falló${attempt > 1 ? ` (intento ${attempt})` : ""}: ${res.error}`, { url, ms: res.ms });
      last = res.error;
      if (res.tab) await site.reset();
    }
    if (attempt < tries) {
      const wait = 20000 * 2 ** (attempt - 1) + Math.random() * 5000;
      log("info", site.src, `Reintento en ${Math.round(wait / 1000)} s (${attempt + 1} de ${tries}).`);
      await pause(wait, `Reintento de ${site.name}`);
    }
  }
  throw new Error(`${site.name} no respondió bien después de ${tries} intentos (${last})`);
}

/** Llamada a la API de MiColector (desde aquí, sin pasar por eBay). Reintenta fallas de red y 5xx. */
async function api(path, body, { tries = 5, what = "" } = {}) {
  let last = "";
  for (let attempt = 1; attempt <= tries; attempt++) {
    if (stopFlag && !body) throw new Stop();
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 60000);
    if (!body) stopped.then(() => ctl.abort());
    const t0 = performance.now();
    const method = body ? "POST" : "GET";
    try {
      const r = await fetch(API + path, body
        ? { method, headers: { "content-type": "text/plain" }, body: JSON.stringify({ token: cfg.token, ...body }), signal: ctl.signal }
        : { signal: ctl.signal, cache: "no-store" });
      const text = await r.text();
      const ms = Math.round(performance.now() - t0);
      let json = null;
      try { json = JSON.parse(text); } catch { /* no es JSON */ }
      log(r.ok ? "req" : "warn", "api", `${method} ${path.split("?")[0]}${what ? " (" + what + ")" : ""} → ${r.status} · ${ms} ms`, r.ok ? (body ? text.slice(0, 400) : undefined) : text.slice(0, 1500));
      if (r.status === 401) throw new TokenError("MiColector dice que el token no es correcto (EBAY_INGEST_TOKEN). Revísalo en la ventanita.");
      if (r.ok) {
        if (json === null) throw new Error("MiColector no respondió JSON: " + text.slice(0, 200));
        return json;
      }
      if (r.status >= 400 && r.status < 500 && r.status !== 408 && r.status !== 429) throw new Error(`MiColector respondió ${r.status}: ${text.slice(0, 300)}`);
      last = `respondió ${r.status}`;
    } catch (e) {
      if (e instanceof TokenError || /respondió 4\d\d/.test(e.message)) throw e;
      if (!(e instanceof Error) || e.message.startsWith("MiColector no respondió JSON")) throw e;
      if (stopFlag && !body) throw new Stop();
      last = e.name === "AbortError" ? "tiempo agotado (60 s)" : e.message;
      log("warn", "api", `${method} ${path.split("?")[0]} falló (intento ${attempt} de ${tries}): ${last}`);
    } finally { clearTimeout(timer); }
    if (attempt < tries) await pause([5, 15, 45, 90, 180][attempt - 1] * 1000, "Reintento con MiColector", true);
  }
  throw new Error(`MiColector no respondió después de ${tries} intentos (${last})`);
}

/** Espera con cuenta regresiva visible; se corta si tocas Detener (salvo force, para no perder envíos). */
async function pause(ms, label, force = false) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (stopFlag && !force) throw new Stop();
    setCountdown(`${label}: ${Math.ceil((end - Date.now()) / 1000)} s`);
    await Promise.race([sleep(Math.min(1000, end - Date.now())), force ? new Promise(() => {}) : stopped]);
  }
  setCountdown("");
}

const gap = () => (cfg.gapMin + Math.random() * Math.max(cfg.gapMax - cfg.gapMin, 0)) * 1000;

// ====================== eBay ======================
const EBAY_CHALLENGE = /captcha|splashui\/challenge|Pardon Our Interruption|Security Measure/i;
const txt = (el, sel) => (el.querySelector(sel)?.textContent ?? "").replace(/\s+/g, " ").trim();
const key = (it) => ({ product_id: it.product_id, lang: it.lang, ...(it.grade ? { grade: it.grade } : {}) });
const gradeTxt = (g) => (g ? g.toUpperCase().replace("PSA", "PSA ") : "suelta (raw)");
const label = (it) => `${it.name ? `${it.name}${it.number ? " " + it.number : ""}${it.set_name ? " · " + it.set_name : ""}` : "#" + it.product_id} (${it.lang === "jp" ? "japonesa" : "inglesa"}, ${gradeTxt(it.grade)})`;

async function sendEbay(batch, st) {
  if (!batch.length) return;
  try {
    const r = await api("/ebay/results", { results: batch }, { what: `${batch.length} cartas` });
    st.sent += batch.length;
    log("ok", "api", `Subí ${batch.length} cartas a MiColector: ${JSON.stringify(r.saved ?? r)}`);
    wait.soon();
  } catch (e) {
    if (e instanceof TokenError) throw e;
    st.unsent = (st.unsent ?? 0) + batch.length;
    const { pendingEbay } = await get();
    await set({ pendingEbay: pendingEbay.concat(batch).slice(-600) });
    log("error", "api", `No pude subir ${batch.length} cartas; las guardo y las reintento al empezar la próxima corrida.`, e);
  }
}

async function runEbay(kind, phase) {
  const room = Math.max(cfg.limit - used.ebay, 0);
  if (!room) { log("info", "ebay", `eBay: ya se usaron las ${cfg.limit} cartas de esta corrida; ${phase === "resto" ? "lo pendiente sigue en la próxima" : "lo demás sigue en la próxima"}.`); return { blocked: false, token: false }; }
  const st = { kind, phase, started: new Date().toISOString(), done: 0, total: 0, withSales: 0, empty: 0, failed: 0, sent: 0, unsent: 0, stopped: null, finished: false, grades: null };
  const save = () => set({ status: { ...st } });
  await save();
  const site = new SiteTab("ebay", "eBay", "https://www.ebay.com/");
  let blocked = false;
  let batch = [];
  log("info", "ebay", `=== eBay${phase ? " · " + PHASE_TXT[phase] : ""}: empieza corrida ${kind} (hasta ${room} cartas, una cada ${cfg.gapMin}-${cfg.gapMax} s${cfg.restEvery ? `, descanso de ${cfg.restMin} min cada ${cfg.restEvery}` : ""}) ===`);
  try {
    // Lo que no se pudo subir la vez pasada va primero.
    const { pendingEbay } = await get();
    if (phase !== "resto" && pendingEbay.length) {
      log("info", "api", `Reintento subir ${pendingEbay.length} cartas que quedaron pendientes.`);
      await set({ pendingEbay: [] });
      for (let i = 0; i < pendingEbay.length; i += 25) await sendEbay(pendingEbay.slice(i, i + 25), st);
    }
    // Con vueltas se pide la fila completa (máx 600) y aquí se separa lo bajo demanda del relleno.
    const q = await api("/ebay/queue?limit=" + (phase ? 600 : room), null, { what: phase ? "fila completa" : `hasta ${room}` });
    const full = Array.isArray(q.items) ? q.items : [];
    const tagged = full.some((it) => it.why);
    if (phase && !tagged) log("warn", "ebay", "MiColector aún no dice qué cartas son de portafolios (servidor viejo): esta vez va la fila en su orden normal.");
    const items = !phase ? full
      : !tagged ? (phase === "demanda" ? full.slice(0, room) : [])
      : full.filter((it) => DEMAND_CARD.has(it.why) === (phase === "demanda")).slice(0, room);
    if (phase && tagged) log("info", "ebay", phase === "demanda"
      ? `Bajo demanda en eBay: ${full.filter((it) => it.why === "portafolio").length} de portafolios y ${full.filter((it) => it.why === "abierta").length} de fichas abiertas.`
      : `Lo pendiente del sitio en eBay: ${full.filter((it) => it.why === "relleno").length}${full.length >= 600 ? "+" : ""} por popularidad.`);
    st.total = items.length;
    wait.plan("ebay", items.map((it) => ({ what: `${it.name ?? "#" + it.product_id}${it.number ? " " + it.number : ""}`, where: it.set_name ?? "", kind: gradeTxt(it.grade) + (it.lang === "jp" ? " · JP" : "") })));
    // Faltantes por grado: lo que la fila tenía pendiente al empezar. Se pide la fila completa (máx 600) solo para contar.
    let all = phase ? full : items;
    if (!phase && cfg.limit < 600) all = (await api("/ebay/queue?limit=600", null, { what: "contar faltantes" }).catch(() => ({ items }))).items ?? items;
    st.grades = {};
    for (const it of all) { const g = (st.grades[it.grade ?? ""] ??= { due: 0, done: 0, priced: 0 }); g.due++; }
    st.queueSize = all.length;
    st.queueCapped = all.length >= 600;
    st.queueAt = new Date().toISOString();
    const gtxt = (k) => st.grades[k]?.due ?? 0;
    log("info", "ebay", `La fila tiene ${all.length}${st.queueCapped ? "+" : ""} cartas pendientes: ${gtxt("")} sueltas, ${gtxt("psa10")} PSA 10, ${gtxt("psa9")} PSA 9. En esta corrida van ${items.length}.`);
    await save();
    if (!items.length) log("ok", "ebay", phase === "demanda" ? "Nada bajo demanda pendiente en eBay." : "No hay cartas pendientes en la fila de eBay. Nada que hacer.");
    let streak = 0;
    for (const [i, it] of items.entries()) {
      if (stopFlag) throw new Stop();
      log("info", "ebay", `(${i + 1}/${items.length}) Busco ventas ${gradeTxt(it.grade)} de ${it.name ?? "#" + it.product_id}${it.number ? " " + it.number : ""}${it.set_name ? " · set " + it.set_name : ""} (${it.lang === "jp" ? "japonesa" : "inglesa"})`, it.url);
      wait.mark("ebay", i, "buscando");
      let res;
      try {
        res = await fetchSite(site, it.url);
      } catch (e) {
        if (e instanceof Stop) throw e;
        st.failed++;
        streak++;
        log("error", "ebay", `No pude leer ${label(it)}; la salto (se repite en otra corrida).`, e);
        wait.mark("ebay", i, "falló");
        await save();
        if (streak >= 3) throw new Error("3 cartas seguidas fallaron por red o por eBay. Me detengo; revisa tu internet y vuelve a correr.");
        await pause(gap(), "Siguiente carta");
        continue;
      }
      streak = 0;
      const html = res.html;
      const challenge = EBAY_CHALLENGE.test(html) && !/srp-results/.test(html);
      if (res.status === 403 || res.status === 429 || /signin\.ebay\.|splashui/.test(res.url) || challenge) {
        batch.push({ ...key(it), blocked: true });
        const why = /signin/.test(res.url) ? "pidió iniciar sesión" : res.status === 429 ? "respondió 429 (demasiadas búsquedas)" : res.status === 403 ? "respondió 403 (prohibido)" : "mostró captcha / verificación";
        st.stopped = /signin/.test(res.url)
          ? "eBay pidió iniciar sesión. Entra a eBay en este navegador y vuelve a encender la extensión."
          : `eBay ${why} en la carta ${i + 1}. Me detuve y apagué la extensión; espera unos días antes de volver a encenderla.`;
        log("error", "ebay", `BLOQUEO: eBay ${why} en ${label(it)}. Me detengo (no se evade nada).`, { status: res.status, url: res.url, inicio: html.slice(0, 600) });
        blocked = true;
        break;
      }
      const doc = new DOMParser().parseFromString(html, "text/html");
      // eBay mete una tarjeta falsa "Shop on eBay" (anuncio, siempre $20.00) al inicio: no es una venta.
      const cards = [...doc.querySelectorAll("li.s-card, li.s-item")].slice(0, 61).map((li) => [
        txt(li, ".s-card__title, .s-item__title").replace(/^New Listing\s*/i, "").replace(/(Opens in a new window or tab|Se abre en una ventana nueva)$/i, "").trim(),
        txt(li, ".s-card__price, .s-item__price"),
        txt(li, ".s-card__caption, .s-item__caption, .s-item__title--tag"),
      ]).filter(([title, price]) => title && price && !/^(Shop on eBay|Compra en eBay)$/i.test(title)).slice(0, 60);
      const g = (st.grades[it.grade ?? ""] ??= { due: 0, done: 0, priced: 0 });
      g.done++;
      if (cards.length) { st.withSales++; g.priced++; } else st.empty++;
      if (!cards.length && !/srp-results|srp-river|s-card/.test(html)) {
        log("warn", "ebay", `La página de ${label(it)} no parece de resultados (¿cambió eBay?). Título: "${doc.title}"`, html.slice(0, 1500));
      } else {
        log(cards.length ? "ok" : "info", "ebay", `${label(it)}: ${cards.length} ventas leídas${cards[0] ? ` · 1ª: ${cards[0][1]} "${cards[0][0].slice(0, 70)}"` : ""}`);
      }
      batch.push({ ...key(it), cards });
      wait.mark("ebay", i, cards.length ? `${cards.length} ventas` : "sin ventas");
      st.done = i + 1;
      used.ebay++;
      await save();
      if (batch.length >= 5) { await sendEbay(batch, st); batch = []; await save(); }
      if (i < items.length - 1) {
        if (cfg.restEvery && st.done % cfg.restEvery === 0) {
          log("info", "ebay", `Llevo ${st.done}: descanso de ${cfg.restMin} min para ir despacio.`);
          await pause(cfg.restMin * 60000, "Descanso");
        } else await pause(gap(), "Siguiente carta");
      }
    }
    await sendEbay(batch, st);
    batch = [];
  } catch (e) {
    // Lo ya leído se sube aunque la corrida se haya detenido.
    if (batch.length && !(e instanceof TokenError)) { log("info", "api", `Subo las ${batch.length} cartas que ya estaban leídas.`); await sendEbay(batch, st).catch(() => {}); }
    if (e instanceof Stop) st.stopped = "La detuviste tú.";
    else st.stopped = (e instanceof TokenError ? "" : "error: ") + e.message;
    log(e instanceof Stop ? "warn" : "error", "ebay", e instanceof Stop ? "Corrida de eBay detenida por ti." : "La corrida de eBay se detuvo por un error.", e instanceof Stop ? undefined : e);
  }
  st.finished = true;
  st.ended = new Date().toISOString();
  await save();
  await site.close();
  if (blocked) await set({ enabled: false });
  log(st.stopped ? "warn" : "ok", "ebay", `=== eBay${phase ? " (" + (phase === "demanda" ? "bajo demanda" : "resto") + ")" : ""} terminó: ${st.done}/${st.total} cartas, ${st.withSales} con ventas, ${st.empty} sin ventas, ${st.failed} fallidas, ${st.sent} subidas${st.unsent ? `, ${st.unsent} sin subir` : ""}${blocked ? " · EXTENSIÓN APAGADA POR BLOQUEO" : ""} ===`);
  return { blocked, token: /token/.test(st.stopped ?? "") };
}

// ====================== PriceCharting ======================
const WHY_SET = { demanda: "trae cartas pedidas (portafolio / abiertas)", nuevo: "set nunca leído", refresco: "toca actualizar", reintento: "reintento (antes pidió verificación)" };
const WHY_CARD = { portafolio: "está en un portafolio", abierta: "alguien abrió su ficha", popularidad: "relleno por popularidad" };
/** Por si MiColector aún no manda info del set (servidor viejo): se adivina por el slug. */
function guessInfo(slug) {
  const jp = /japanese/.test(slug);
  const price = jp && /^(one-piece|dragon-ball|gundam)/.test(slug);
  const game = (slug.match(/^(pokemon|one-piece|dragon-ball-fusion-world|dragon-ball-super|dragon-ball|gundam|digimon|yugioh|lorcana|magic|star-wars-unlimited|sorcery)/) ?? ["?"])[0];
  return { game, lang: jp ? "jp" : "en", price, why: "nuevo" };
}
const PC_HOME = "https://www.pricecharting.com";
async function pcLoad(site, path, init) {
  const res = await fetchSite(site, PC_HOME + path, init, { blockStatuses: [403, 429, 503] });
  const doc = new DOMParser().parseFromString(res.html, "text/html");
  const challenge = /challenge-platform|cf-chl|Just a moment|Un momento/i.test(res.html) && !doc.querySelector("#console-page, #search-results, .home-box, #games_table");
  if (res.status === 403 || res.status === 429 || res.status === 503 || challenge) {
    log("error", "pc", `BLOQUEO: PriceCharting ${challenge ? "pidió verificación" : "respondió " + res.status} en ${path}. Me detengo.`, res.html.slice(0, 600));
    throw new Blocked("PriceCharting pidió verificación");
  }
  if (res.status >= 400) throw new Error(`PriceCharting respondió ${res.status} en ${path}`);
  return doc;
}
const rowsOf = (doc) => [...doc.querySelectorAll('[id^="product-"][data-product]')].map((el) => {
  const a = el.querySelector(".title a");
  const href = (a?.getAttribute("href") ?? "").replace(/^https?:\/\/[^/]+/, "").split(/[?#]/)[0];
  return [Number(el.getAttribute("data-product")), (a?.textContent ?? "").replace(/\s+/g, " ").trim(),
    (el.querySelector(".used-price .js-price, .js-price")?.textContent ?? "").trim(), href];
});

async function sendPc(slug, rows, st) {
  try {
    const res = await api("/pc/results", { slug, rows }, { what: `${slug}, ${rows.length} filas` });
    return res;
  } catch (e) {
    if (e instanceof TokenError) throw e;
    st.failed++;
    st.lastError = e.message;
    const { pendingPc } = await get();
    await set({ pendingPc: pendingPc.filter((p) => p.slug !== slug).concat([{ slug, rows }]).slice(-50) });
    log("error", "api", `No pude subir el set ${slug}; lo guardo para reintentar la próxima corrida.`, e);
    return {};
  }
}

async function runPc(kind, phase, mapOnly = false) {
  const st = { kind, phase, started: new Date().toISOString(), sets: 0, total: 0, rows: 0, matched: 0, priced: 0, capped: 0, failed: 0, cards: 0, cardsTotal: 0, graded: 0, stopped: null, finished: false };
  const save = () => set({ pcStatus: { ...st } });
  await save();
  const site = new SiteTab("pc", "PriceCharting", PC_HOME + "/");
  let slug = null;
  const room = Math.max(cfg.pcLimit - used.pcSets, 0);
  let blocked = false;
  log("info", "pc", `=== PriceCharting${phase ? " · " + PHASE_TXT[phase] : ""}: empieza corrida ${kind} (hasta ${room} sets) ===`);
  try {
    const { pendingPc } = await get();
    if (phase !== "resto" && pendingPc.length) {
      log("info", "api", `Reintento subir ${pendingPc.length} sets que quedaron pendientes.`);
      await set({ pendingPc: [] });
      for (const p of pendingPc) await sendPc(p.slug, p.rows, st);
    }
    const ask = phase ? 300 : Math.max(room, 1);
    let q = await api("/pc/queue?limit=" + ask, null, { what: phase ? "fila completa" : `hasta ${room}` });
    if (q.discover && room) {
      log("info", "pc", `Toca buscar sets nuevos en ${q.categories.length} categorías.`);
      const slugs = new Set();
      for (const c of q.categories) {
        const doc = await pcLoad(site, "/category/" + c);
        let n = 0;
        for (const a of doc.querySelectorAll('a[href*="/console/"]')) {
          const m = (a.getAttribute("href") ?? "").match(/\/console\/([^/?#]+)/);
          // Todos los sets (inglés y japonés); MiColector ignora los de idiomas o juegos que no usamos.
          if (m) { slugs.add(decodeURIComponent(m[1])); n++; }
        }
        log("info", "pc", `Categoría ${c}: ${n} ligas a sets.`);
        await pause(gap() * 0.7, "Siguiente categoría");
      }
      const r = await api("/pc/sets", { slugs: [...slugs] }, { what: `${slugs.size} sets` });
      log("ok", "pc", `Sets encontrados: ${slugs.size} (nuevos guardados: ${r.saved}).`);
      q = await api("/pc/queue?limit=" + ask, null, { what: phase ? "fila completa" : `hasta ${room}` });
    }
    const info = q.info ?? {};
    const inf = (s) => info[s] ?? guessInfo(s);
    // 1ª vuelta: solo sets con cartas pedidas (portafolios / abiertas); 2ª: los demás. Siempre dentro del tope.
    q.sets = (phase ? q.sets.filter((s) => (inf(s).why === "demanda") === (phase === "demanda")) : q.sets).slice(0, room);
    st.total = q.sets.length;
    await save();
    if (!q.sets.length) log("ok", "pc", phase === "demanda" ? "Ningún set con cartas pedidas por leer en PriceCharting." : room ? "No hay sets pendientes en PriceCharting. Nada que hacer." : `Ya se leyeron los ${cfg.pcLimit} sets de esta corrida.`);
    else {
      const all = q.sets.map(inf);
      const by = (f) => all.filter(f).length;
      log("info", "pc", `${q.sets.length} sets por leer: ${by((x) => x.price)} japoneses con precio suelto (raw) y ${by((x) => !x.price)} solo para empatar cartas y luego leer su PSA 10 / PSA 9` +
        ` · por qué: ${by((x) => x.why === "demanda")} traen cartas pedidas, ${by((x) => x.why === "nuevo")} nunca leídos, ${by((x) => x.why === "refresco")} para actualizar, ${by((x) => x.why === "reintento")} reintentos.`);
    }
    wait.plan("pcSets", q.sets.map((s) => { const x = inf(s); return { what: s, where: `${x.game}${x.lang === "jp" ? " (japonés)" : " (inglés)"}`, kind: (x.price ? "precio suelto" : "empate para PSA") + " · " + WHY_SET[x.why] }; }));
    for (const [i, s] of q.sets.entries()) {
      if (stopFlag) throw new Stop();
      slug = s;
      const x = inf(s);
      log("info", "pc", `(${i + 1}/${q.sets.length}) Leo el set ${s} · ${x.game} (${x.lang === "jp" ? "japonés" : "inglés"}) · ` +
        (x.price ? "busco el precio suelto (raw) de cada carta" : "solo aprendo qué carta es cuál para leer su PSA 10 / PSA 9 después (el precio suelto inglés sigue de TCGplayer)") +
        ` · ${WHY_SET[x.why]}${x.demand ? ` (${x.demand} cartas pedidas sin empatar)` : ""}`);
      wait.mark("pcSets", i, "leyendo");
      const base = "/console/" + encodeURIComponent(s);
      let rows;
      try {
        let doc = await pcLoad(site, base + "?" + new URLSearchParams({ sort: "model-number", "exclude-hardware": "true" }));
        rows = rowsOf(doc);
        for (let page = 0; page < 30; page++) {
          const form = doc.querySelector("form.next_page, form.js-next-page");
          if (!form) break;
          const body = new URLSearchParams();
          for (const inp of form.querySelectorAll("input[name]")) body.set(inp.name, inp.value);
          await pause(gap() * 0.7, "Siguiente página del set");
          doc = await pcLoad(site, base, { method: "POST", body: body.toString(), headers: { "content-type": "application/x-www-form-urlencoded" } });
          const more = rowsOf(doc);
          log("info", "pc", `  página ${page + 2}: ${more.length} filas más.`);
          if (!more.length) break;
          rows.push(...more);
        }
      } catch (e) {
        if (e instanceof Stop || e instanceof Blocked) throw e;
        st.failed++;
        st.lastError = e.message;
        log("error", "pc", `No pude leer el set ${s}; lo salto.`, e);
        wait.mark("pcSets", i, "falló");
        await save();
        if (i < q.sets.length - 1) await pause(gap(), "Siguiente set");
        continue;
      }
      if (!rows.length) log("warn", "pc", `El set ${s} no trajo filas (¿cambió la página?).`);
      const res = await sendPc(s, rows, st);
      st.sets = i + 1;
      used.pcSets++;
      st.rows += rows.length;
      st.matched += res.matched ?? 0;
      st.priced += res.priced ?? 0;
      st.capped += res.capped ?? 0;
      log(res.matched || !rows.length ? "ok" : "warn", "pc", `Set ${s}: ${rows.length} cartas en la página · ${res.matched ?? 0} empatadas con las nuestras` +
        (x.price ? ` · ${res.priced ?? 0} con precio suelto${res.capped ? ` · ${res.capped} topadas (precio de alterna)` : ""}` : " (listas para PSA; precio suelto: no aplica, es inglés)") +
        (rows.length && !res.matched ? " · ninguna empató: revisar números o nombre del set" : ""));
      wait.mark("pcSets", i, `${res.matched ?? 0} empatadas`);
      await save();
      if (i < q.sets.length - 1) {
        if (cfg.restEvery && (i + 1) % Math.max(Math.round(cfg.restEvery / 3), 5) === 0) {
          log("info", "pc", `Descanso de ${cfg.restMin} min.`);
          await pause(cfg.restMin * 60000, "Descanso");
        } else await pause(gap() * 0.7, "Siguiente set");
      }
    }
    slug = null;
    if (!mapOnly) await runPcCards(site, st, save, phase);
  } catch (e) {
    if (e instanceof Blocked) {
      blocked = true;
      st.stopped = `PriceCharting pidió verificación${slug ? " en el set " + (st.sets + 1) : pcCardNow ? " en la carta " + (st.cards + 1) : ""}. Me detuve; abre pricecharting.com tú mismo y vuelve a intentarlo otro día.`;
      if (slug) await api("/pc/results", { slug, blocked: true }, { tries: 2, what: "marcar bloqueo" }).catch(() => {});
      if (pcCardNow) await api("/pc/cards/results", { items: [{ pcId: pcCardNow, blocked: true }] }, { tries: 2, what: "marcar bloqueo" }).catch(() => {});
    } else if (e instanceof Stop) {
      st.stopped = "La detuviste tú.";
      log("warn", "pc", "Corrida de PriceCharting detenida por ti.");
    } else {
      st.stopped = "error: " + e.message;
      log("error", "pc", "La corrida de PriceCharting se detuvo por un error.", e);
    }
  }
  st.finished = true;
  st.ended = new Date().toISOString();
  await save();
  await site.close();
  log(st.stopped ? "warn" : "ok", "pc", `=== PriceCharting${phase ? " (" + (phase === "demanda" ? "bajo demanda" : "resto") + ")" : ""} terminó: ${st.sets}/${st.total} sets, ${st.rows} filas, ${st.priced} con precio, ${st.cards}/${st.cardsTotal} cartas PSA, ${st.failed} fallidos ===`);
  return { blocked };
}

// ---------- PriceCharting carta por carta: PSA 10 y PSA 9 con sus últimas ventas ----------
// MiColector decide el orden: cartas de portafolios, luego las que alguien abrió, luego por popularidad.
let pcCardNow = null;
const money = (t) => (String(t ?? "").replace(/\s+/g, " ").match(/\$\s?[\d,]+(?:\.\d+)?/) ?? [""])[0].replace(/\s/g, "");
/** Ventas de una pestaña de la página de la carta: [{date, title, price}], más recientes primero. */
const salesOf = (doc, cls) => {
  const box = doc.querySelector(`div.${cls}:not(.tab)`);
  if (!box) return [];
  return [...box.querySelectorAll('tr[id^="ebay-"]')].map((tr) => ({
    date: txt(tr, "td.date"), title: txt(tr, "td.title"), price: money(txt(tr, "td.numeric .js-price") || txt(tr, "td.numeric")),
  })).filter((x) => x.price).slice(0, 10);
};
/** Lo que nos sirve de la página de una carta: precio PSA 10 y ventas de PSA 10 y de "Grade 9" (MiColector deja solo PSA 9). */
function cardOf(doc) {
  const raw = money(doc.querySelector("#used_price .js-price, #used_price, .used-price .js-price")?.textContent);
  const psa10 = money(doc.querySelector("#manual_only_price .js-price, #manual_only_price .price, #manual_only_price")?.textContent);
  return { raw: raw || null, psa10: psa10 || null, psa10Sales: salesOf(doc, "completed-auctions-manual-only").slice(0, 3), psa9Sales: salesOf(doc, "completed-auctions-graded") };
}

/** Nombre de cada carta leída (pcId → nombre) para decir qué guardó MiColector. */
const pcNames = new Map();
const usd = (n) => (n == null ? "—" : "$" + Number(n).toFixed(2));
const LANG = { en: "inglés", jp: "japonés" };
/** Ventas de "Grade 9" que MiColector toma como PSA 9 (mismo filtro que el servidor: solo "PSA 9", sin autógrafo ni otras casas). */
const isPsa9 = (s) => /\bpsa\s*(mint\s*)?9(?!\d|\.\d)/i.test(s.title) && !/\b(auto|autograph|signed|bgs|cgc|sgc|beckett)\b/i.test(s.title);

async function sendPcCards(items, st) {
  if (!items.length) return;
  try {
    const r = await api("/pc/cards/results", { items }, { what: `${items.length} cartas` });
    st.graded += (r.results ?? []).filter((x) => x.status === "ok").length;
    wait.soon();
    // Una sola página por carta guarda los dos grados en el idioma de esa carta.
    (r.results ?? []).forEach((x, k) => {
      const it = items[k];
      if (!it || it.blocked || !x.lang) return;
      log(x.status === "ok" ? "ok" : "info", "api",
        `Guardado ${pcNames.get(it.pcId) ?? "carta " + it.pcId} (${LANG[x.lang] ?? x.lang}): PSA 10 ${usd(x.psa10)} · PSA 9 ${usd(x.psa9)}`);
    });
  } catch (e) {
    if (e instanceof TokenError) throw e;
    st.failed++;
    st.lastError = e.message;
    const { pendingPcCards = [] } = await chrome.storage.local.get({ pendingPcCards: [] });
    await set({ pendingPcCards: pendingPcCards.concat(items).slice(-300) });
    log("error", "api", `No pude subir ${items.length} cartas de PriceCharting; las guardo para la próxima corrida.`, e);
  }
}

async function runPcCards(site, st, save, phase) {
  if (!cfg.pcCardLimit) { log("info", "pc", "Cartas PSA de PriceCharting apagadas (0 en la ventanita)."); return; }
  const room = Math.max(cfg.pcCardLimit - used.pcCards, 0);
  if (!room) { log("info", "pc", `Ya se leyeron las ${cfg.pcCardLimit} cartas PSA de esta corrida.`); return; }
  const { pendingPcCards = [] } = await chrome.storage.local.get({ pendingPcCards: [] });
  if (phase !== "resto" && pendingPcCards.length) {
    await set({ pendingPcCards: [] });
    for (let i = 0; i < pendingPcCards.length; i += 10) await sendPcCards(pendingPcCards.slice(i, i + 10), st);
  }
  const q = await api("/pc/cards/queue?limit=" + (phase ? 300 : room), null, { what: phase ? "fila completa" : `hasta ${room} cartas` });
  const fullCards = q.cards ?? [];
  // 1ª vuelta: cartas de portafolios y fichas abiertas; 2ª: relleno por popularidad.
  const cards = (phase ? fullCards.filter((c) => DEMAND_CARD.has(c.why) === (phase === "demanda")) : fullCards).slice(0, room);
  st.cardsTotal = cards.length;
  await save();
  const byWhy = (w) => cards.filter((c) => c.why === w).length;
  log("info", "pc", `=== PSA 10 y PSA 9 carta por carta: ${cards.length} por leer` + (cards[0]?.why ? ` (${byWhy("portafolio")} de portafolios, ${byWhy("abierta")} que alguien abrió, ${byWhy("popularidad")} por popularidad)` : " (portafolios y abiertas primero)") + " ===");
  wait.plan("pcCards", cards.map((c) => ({ what: c.name, where: [c.set_name, c.game].filter(Boolean).join(" · "), kind: "PSA 10 + PSA 9" + (c.why ? " · " + WHY_CARD[c.why] : "") })));
  let batch = [];
  try {
    for (const [i, c] of cards.entries()) {
      if (stopFlag) throw new Stop();
      pcCardNow = c.pc_id;
      log("info", "pc", `(${i + 1}/${cards.length}) Busco PSA 10 y PSA 9 de ${c.name}${c.set_name ? " · set " + c.set_name : ""}${c.game ? " · " + c.game : ""}${c.why ? " · " + WHY_CARD[c.why] : ""}`, PC_HOME + c.url);
      wait.mark("pcCards", i, "leyendo");
      let item;
      try {
        const doc = await pcLoad(site, c.url);
        item = { pcId: c.pc_id, ...cardOf(doc) };
        pcNames.set(c.pc_id, c.name);
      } catch (e) {
        if (e instanceof Stop || e instanceof Blocked) throw e;
        st.failed++;
        st.lastError = e.message;
        log("error", "pc", `No pude leer la carta ${c.name}; la salto.`, e);
        wait.mark("pcCards", i, "falló");
      }
      pcCardNow = null;
      if (item) {
        batch.push(item);
        const n9 = item.psa9Sales.filter(isPsa9).length;
        log("ok", "pc", `  ${c.name}: PSA 10 ${item.psa10 ?? "—"} · ${item.psa10Sales.length} ventas PSA 10 · ${n9} ventas PSA 9 (de ${item.psa9Sales.length} de grado 9)`);
        wait.mark("pcCards", i, `PSA 10 ${item.psa10 ?? "—"}`);
      }
      st.cards = i + 1;
      used.pcCards++;
      if (batch.length >= 10) { await sendPcCards(batch, st); batch = []; }
      await save();
      if (i < cards.length - 1) {
        if (cfg.restEvery && (i + 1) % cfg.restEvery === 0) {
          log("info", "pc", `Descanso de ${cfg.restMin} min.`);
          await pause(cfg.restMin * 60000, "Descanso");
        } else await pause(gap(), "Siguiente carta");
      }
    }
  } finally {
    // Lo ya leído se sube aunque la corrida se detenga.
    await sendPcCards(batch, st);
    await save();
  }
}

// ====================== Corrida ======================
async function startUnifiedRun(kind) {
  const s = await get();
  // El catálogo de PriceCharting se mantiene en segundo plano en cada recorrido.
  cfg = { ...s, pcLimit: Math.max(Number(s.pcLimit) || 0, 40) };
  if (isRunning(s)) { log("warn", "sys", "Ya hay una corrida viva. No empiezo otra."); return; }
  if (!s.token) { log("error", "sys", "Falta el token de MiColector. Ponlo en la ventanita de la extensión y guarda."); return; }
  runId = crypto.randomUUID();
  resetStop();
  const run = { id: runId, what: "all", kind, started: Date.now(), heartbeat: Date.now() };
  await set({ run, lastRun: Date.now(), pcStatus: null });
  const beat = setInterval(() => {
    set({ run: { ...run, heartbeat: Date.now() } });
    if (Date.now() - lastActivity > 240000 && !$("countdown").textContent) {
      log("warn", "sys", "Sin avance desde " + hhmm(lastActivity) + "; puedes detener y volver a iniciar.");
      lastActivity = Date.now();
    }
  }, 20000);
  const me = await chrome.tabs.getCurrent();
  if (me) chrome.tabs.update(me.id, { autoDiscardable: false }).catch(() => {});
  document.title = "▶ Recorrido 4.0 · MiColector";
  chrome.action.setBadgeBackgroundColor({ color: "#B39DFF" });
  chrome.action.setBadgeText({ text: "▶" });
  wait.start();
  const st = { kind, started: new Date().toISOString(), done: 0, total: 0, withSales: 0, empty: 0, failed: 0, sent: 0, unsent: 0, stopped: null, finished: false };
  const save = () => set({ status: { ...st }, pcStatus: null });
  let ebayBlocked = false;
  let pcBlocked = false;
  let ebaySite = null;
  let pcSite = null;
  log("info", "sys", "Empieza recorrido 4.0: portafolios, fichas visitadas y, al final, precios vencidos (20 días). En cada carta reviso eBay y PriceCharting antes de pasar a la siguiente.");
  try {
    let q;
    try {
      q = await api("/collector/queue?limit=" + Math.min(s.limit, 600), null, { what: "fila unificada de cartas" });
    } catch (e) {
      if (!/respondió 404/.test(e.message)) throw e;
      log("warn", "api", "El servidor aún no publica la cola unificada 4.0. Uso las filas anteriores; algunas cartas podrían no traer todavía todos los idiomas y grados.");
      const [ebay, pc] = await Promise.all([
        api("/ebay/queue?limit=" + Math.min(s.limit * 6, 600), null, { what: "fila eBay compatible" }),
        api("/pc/cards/queue?limit=" + Math.min(s.limit, 300), null, { what: "fila PriceCharting compatible" }),
      ]);
      q = { ebay: ebay.items ?? [], pc_cards: pc.cards ?? [] };
    }
    const cards = new Map();
    const getCard = (id, meta = {}) => {
      const key = String(id);
      if (!cards.has(key)) cards.set(key, { product_id: Number(id), name: meta.name ?? "Carta " + id, number: meta.number ?? "", set_name: meta.set_name ?? "", why: meta.why ?? "relleno", ebay: [], pc: null, order: cards.size });
      const c = cards.get(key);
      for (const k of ["name", "number", "set_name"]) if (!c[k] && meta[k]) c[k] = meta[k];
      if (priority(meta.why) < priority(c.why)) c.why = meta.why;
      return c;
    };
    const priority = (why) => why === "portafolio" ? 0 : why === "abierta" ? 1 : 2;
    for (const item of q.ebay ?? []) getCard(item.product_id, item).ebay.push(item);
    for (const item of q.pc_cards ?? []) {
      const c = getCard(item.product_id, { ...item, why: item.why === "popularidad" ? "relleno" : item.why });
      c.pc = item;
    }
    const items = [...cards.values()].sort((a, b) => priority(a.why) - priority(b.why) || a.order - b.order).slice(0, s.limit);
    st.total = items.length;
    st.queueSize = cards.size;
    st.queueCapped = cards.size > items.length;
    st.queueAt = new Date().toISOString();
    st.grades = {};
    for (const c of items) for (const task of c.ebay) {
      const g = st.grades[task.grade ?? ""] ??= { due: 0, done: 0, priced: 0 };
      g.due++;
    }
    await save();
    wait.plan("ebay", items.map((c) => ({ what: c.name + (c.number ? " " + c.number : ""), where: c.set_name, kind: (c.why === "portafolio" ? "portafolio" : c.why === "abierta" ? "ficha visitada" : "vencida") + (c.pc ? " · eBay + PriceCharting" : " · eBay") })));
    log("info", "sys", "Fila unificada: " + items.length + (st.queueCapped ? "+" : "") + " cartas · " + items.filter((c) => c.why === "portafolio").length + " de portafolios · " + items.filter((c) => c.why === "abierta").length + " visitadas · " + items.filter((c) => c.why === "relleno").length + " vencidas.");
    if (!items.length) log("ok", "sys", "No hay cartas pendientes de actualización.");
    let streak = 0;
    for (const [i, card] of items.entries()) {
      if (stopFlag) throw new Stop();
      const labelCard = card.name + (card.number ? " " + card.number : "") + (card.set_name ? " · " + card.set_name : "");
      wait.mark("ebay", i, "buscando");
      log("info", "sys", "(" + (i + 1) + "/" + items.length + ") " + labelCard + " · " + card.why + " · eBay " + card.ebay.length + " consultas" + (card.pc ? " · PriceCharting" : ""));
      const saved = [];
      let cardFailed = false;
      // Primero guardamos la base de PriceCharting; después eBay puede reemplazarla
      // si trae ventas recientes y así su updated_at queda como el dato ganador.
      if (card.pc && !pcBlocked && !stopFlag) {
        pcSite ??= new SiteTab("pc", "PriceCharting", PC_HOME + "/");
        pcCardNow = card.pc.pc_id;
        try {
          const doc = await pcLoad(pcSite, card.pc.url);
          const parsed = { pcId: card.pc.pc_id, ...cardOf(doc) };
          const result = await api("/pc/cards/results", { items: [parsed] }, { what: labelCard });
          st.sent++;
          const pcResult = result.results?.[0] ?? {};
          const rawPrice = pcResult.raw ? "raw " + usd(pcResult.raw) : "";
          const psa10Price = pcResult.psa10 ? "PSA 10 " + usd(pcResult.psa10) : "PSA 10 leído";
          const psa9Price = pcResult.psa9 ? "PSA 9 " + usd(pcResult.psa9) : "PSA 9 leído";
          saved.push("PriceCharting " + [rawPrice, psa10Price, psa9Price].filter(Boolean).join(" · "));
          log("ok", "pc", labelCard + " · " + [rawPrice, psa10Price, psa9Price].filter(Boolean).join(" · "));
          streak = 0;
        } catch (e) {
          if (e instanceof Stop || e instanceof TokenError) throw e;
          if (e instanceof Blocked) {
            pcBlocked = true;
            await api("/pc/cards/results", { items: [{ pcId: card.pc.pc_id, blocked: true }] }, { tries: 2, what: "marcar bloqueo" }).catch(() => {});
            log("error", "pc", "PriceCharting pidió verificación. Sigo solo con eBay en las cartas restantes.");
          } else { cardFailed = true; st.failed++; streak++; log("error", "pc", "No pude actualizar PriceCharting para " + labelCard + ".", e); }
        } finally { pcCardNow = null; }
      }
      for (const [j, task] of card.ebay.entries()) {
        if (stopFlag) throw new Stop();
        ebaySite ??= new SiteTab("ebay", "eBay", "https://www.ebay.com/");
        const gradeLabelText = gradeTxt(task.grade);
        try {
          const result = await fetchSite(ebaySite, task.url);
          const challenge = EBAY_CHALLENGE.test(result.html) && !/srp-results/.test(result.html);
          if (result.status === 403 || result.status === 429 || /signin\.ebay\.|splashui/.test(result.url) || challenge) {
            await api("/ebay/results", { results: [{ ...key(task), blocked: true }] }, { tries: 2, what: "marcar bloqueo" }).catch(() => {});
            ebayBlocked = true;
            throw new Blocked("eBay pidió sesión o verificación; detuve todo el recorrido y apagué la extensión.");
          }
          const doc = new DOMParser().parseFromString(result.html, "text/html");
          const sales = [...doc.querySelectorAll("li.s-card, li.s-item")].slice(0, 61).map((li) => [
            txt(li, ".s-card__title, .s-item__title").replace(/^New Listing\s*/i, "").replace(/(Opens in a new window or tab|Se abre en una ventana nueva)$/i, "").trim(),
            txt(li, ".s-card__price, .s-item__price"),
            txt(li, ".s-card__caption, .s-item__caption, .s-item__title--tag"),
          ]).filter(([title, price]) => title && price && !/^(Shop on eBay|Compra en eBay)$/i.test(title)).slice(0, 60);
          const row = { ...key(task), cards: sales };
          const response = await api("/ebay/results", { results: [row] }, { what: labelCard + " " + gradeLabelText });
          st.sent++;
          const first = sales[0];
          const savedPrice = response.results?.[0]?.avg;
          if (first) { st.withSales++; saved.push("eBay " + (task.lang === "jp" ? "JP" : "EN") + " " + gradeLabelText + " · última " + first[1] + (savedPrice ? " · precio " + usd(savedPrice) : "")); }
          else { st.empty++; saved.push("eBay " + (task.lang === "jp" ? "JP" : "EN") + " " + gradeLabelText + " sin ventas"); }
          const g = st.grades[task.grade ?? ""] ??= { due: 0, done: 0, priced: 0 };
          g.done++; if (first) g.priced++;
          log(first ? "ok" : "info", "ebay", labelCard + " · " + (task.lang === "jp" ? "japonés" : "inglés") + " · " + gradeLabelText + ": " + sales.length + " ventas leídas; guardado " + JSON.stringify(response.saved ?? {}));
          await pause(gap(), "Siguiente búsqueda de eBay");
        } catch (e) {
          if (e instanceof Stop || e instanceof Blocked || e instanceof TokenError) throw e;
          cardFailed = true; st.failed++; streak++;
          log("error", "ebay", "No pude leer " + labelCard + " (" + gradeLabelText + ").", e);
          if (streak >= 3) throw new Error("3 búsquedas seguidas fallaron. Revisa tu conexión y vuelve a iniciar.");
        }
      }
      if (saved.length) {
        const { updatedCards = [] } = await chrome.storage.local.get({ updatedCards: [] });
        const entry = { at: new Date().toISOString(), product_id: card.product_id, name: card.name, number: card.number, set_name: card.set_name, why: card.why, saved: saved.join(" · ") };
        await chrome.storage.local.set({ updatedCards: [entry, ...updatedCards.filter((x) => x.product_id !== card.product_id)].slice(0, 2000) });
      }
      st.done = i + 1;
      await save();
      wait.mark("ebay", i, cardFailed ? "actualizada con avisos" : saved.length ? "actualizada" : "sin datos");
      if (ebayBlocked) { st.stopped = "eBay pidió sesión o verificación. El recorrido se detuvo y la extensión se apagó."; break; }
      if (streak >= 3) throw new Error("3 fuentes seguidas fallaron. El recorrido se detuvo.");
      if (i < items.length - 1) {
        if (s.restEvery && (i + 1) % s.restEvery === 0) await pause(s.restMin * 60000, "Descanso del recorrido");
        else await pause(gap(), "Siguiente carta");
      }
    }
    if (!stopFlag && !ebayBlocked && !pcBlocked) {
      await ebaySite?.close(); ebaySite = null;
      await pcSite?.close(); pcSite = null;
      log("info", "pc", "Mantenimiento final: actualizo los enlaces de PriceCharting de cartas nuevas para que entren en el siguiente recorrido.");
      const demandMap = await runPc(kind, "demanda", true);
      if (!demandMap.blocked && !stopFlag) await runPc(kind, "resto", true);
    }
  } catch (e) {
    st.stopped = e instanceof Stop ? "Lo detuviste tú." : e.message;
    if (!(e instanceof Stop)) log("error", "sys", "El recorrido terminó antes de tiempo.", e);
    else log("warn", "sys", "Detuviste el recorrido.");
  } finally {
    st.finished = true; st.ended = new Date().toISOString(); await save();
    clearInterval(beat);
    for (const id of opened) chrome.tabs.remove(id).catch(() => {});
    opened.clear(); await set({ run: null }); runId = null; setCountdown("");
    document.title = "Registro · MiColector";
    chrome.action.setBadgeText({ text: ebayBlocked ? "!" : "" });
    if (ebayBlocked) { chrome.action.setBadgeBackgroundColor({ color: "#FF6F8E" }); await set({ enabled: false }); }
    wait.end();
    log(st.stopped ? "warn" : "ok", "sys", "Recorrido 4.0 terminado: " + st.done + "/" + st.total + " cartas · " + st.withSales + " resultados eBay con ventas · " + st.failed + " errores.");
    await flushLog();
  }
}

async function startRun(_what, kind) {
  return startUnifiedRun(kind ?? "manual");
}
// ====================== Arranque ======================
chrome.storage.local.get({ log: [] }).then(({ log: entries }) => appendLog(entries));
get().then(renderStatus);
chrome.storage.local.get({ updatedCards: [] }).then(({ updatedCards }) => renderUpdated(updatedCards));
chrome.storage.onChanged.addListener((ch) => {
  if (ch.log?.newValue) appendLog(ch.log.newValue);
  if (ch.status || ch.pcStatus || ch.run || ch.pendingEbay || ch.pendingPc) get().then(renderStatus);
  if (ch.updatedCards) renderUpdated(ch.updatedCards.newValue ?? []);
});
setInterval(() => get().then(renderStatus), 15000);

$("runAll").onclick = () => startRun("all", "manual");
$("stop").onclick = async () => {
  if (!runId) {
    // La corrida es de otra pestaña de registro (o quedó colgada de antes): la libero.
    await set({ run: null });
    log("warn", "sys", "Liberé la corrida que estaba marcada como activa en otra pestaña. Si esa pestaña sigue abierta, ciérrala.");
    return;
  }
  if (stopFlag) return;
  stopFlag = true;
  stopWake();
  log("warn", "sys", "Pediste detener: corto lo que esté esperando, subo lo ya leído y paro.");
};
$("clear").onclick = async () => { await chrome.storage.local.set({ log: [] }); $("log").innerHTML = ""; shown = 0; $("errCount").textContent = "0"; $("warnCount").textContent = "0"; };
$("download").onclick = async () => {
  await flushLog();
  const { log: entries } = await chrome.storage.local.get({ log: [] });
  const text = entries.map((e) => `${new Date(e.t).toISOString()} ${e.lvl.toUpperCase().padEnd(5)} [${e.src}] ${e.msg}${e.d ? "\n    " + e.d.replace(/\n/g, "\n    ") : ""}`).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  a.download = `micolector-registro-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.txt`;
  a.click();
};
for (const b of document.querySelectorAll("[data-lvl-filter]")) b.onclick = () => {
  filters.lvl = b.dataset.lvlFilter;
  for (const x of document.querySelectorAll("[data-lvl-filter]")) x.classList.toggle("sel", x === b);
  refilter();
};
for (const b of document.querySelectorAll("[data-tab]")) b.onclick = () => {
  for (const x of document.querySelectorAll("[data-tab]")) x.classList.toggle("sel", x === b);
  $("logPane").hidden = b.dataset.tab !== "log";
  $("waitPane").hidden = b.dataset.tab !== "wait";
  $("updatedPane").hidden = b.dataset.tab !== "updated";
  if (b.dataset.tab === "wait") { wait.render(); wait.refresh(); } else wait.schedule();
  if (b.dataset.tab === "updated") chrome.storage.local.get({ updatedCards: [] }).then(({ updatedCards }) => renderUpdated(updatedCards));
};
$("downloadUpdated").onclick = async () => {
  const { updatedCards = [] } = await chrome.storage.local.get({ updatedCards: [] });
  const csv = ["Fecha,Carta,Set,Motivo,Datos guardados", ...updatedCards.map((x) => [x.at, x.name, x.set_name, x.why, x.saved].map((v) => "\"" + String(v ?? "").replaceAll("\"", "\"\"") + "\"").join(","))].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = "micolector-cartas-actualizadas-" + new Date().toISOString().slice(0, 10) + ".csv";
  a.click();
};
$("clearUpdated").onclick = async () => { await chrome.storage.local.set({ updatedCards: [] }); renderUpdated([]); };
$("search").oninput = () => { filters.q = $("search").value.trim().toLowerCase(); refilter(); };

// Aviso si cierras la pestaña a media corrida.
window.addEventListener("beforeunload", (e) => { if (runId) { e.preventDefault(); e.returnValue = ""; } });

// Corrida pedida desde la ventanita o la alarma; todos los botones inician el mismo recorrido 4.0.
chrome.runtime.onMessage.addListener((msg) => { if (msg?.type === "start") startRun(msg.run, msg.kind ?? "manual"); });
const params = new URLSearchParams(location.search);
if (params.get("run")) {
  const what = params.get("run"), kind = params.get("kind") ?? "manual";
  history.replaceState(null, "", location.pathname);
  startRun(what, kind);
}
// DEFAULTS y LIMITS se importan para que este archivo y la ventanita usen los mismos valores.
void DEFAULTS; void LIMITS;
