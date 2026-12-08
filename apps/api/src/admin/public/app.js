// Panel de admin (sin librerías ni nada de internet). Todo lo que viene de la base se escapa antes de pintarlo.
"use strict";

// ---------- página de entrada ----------
if (document.body.classList.contains("login")) {
  const p = new URLSearchParams(location.search);
  const form = document.querySelector("form");
  const msg = document.createElement("p");
  msg.className = "msg";
  if (p.has("error")) msg.textContent = "Contraseña incorrecta.";
  if (p.has("espera")) msg.textContent = `Demasiados intentos. Espera ${p.get("espera")} s.`;
  if (msg.textContent) form.insertBefore(msg, form.querySelector("input"));
} else {
  start();
}

function start() {
  const $ = (s) => document.querySelector(s);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const nf = new Intl.NumberFormat("es-MX");
  const n = (v) => (v == null ? "—" : nf.format(v));
  const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : "—");
  const usd = (v) => (v == null ? "—" : `US$${nf.format(Math.round(v))}`);
  const TZ = "America/Mexico_City";
  const dt = (v) => (v ? new Date(v).toLocaleString("es-MX", { timeZone: TZ, dateStyle: "short", timeStyle: "short" }) : "—");
  const hm = (v) => new Date(v).toLocaleTimeString("es-MX", { timeZone: TZ, hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const ago = (v) => {
    if (!v) return "nunca";
    const s = (Date.now() - new Date(v)) / 1000;
    if (s < 60) return "hace segundos";
    if (s < 3600) return `hace ${Math.round(s / 60)} min`;
    if (s < 86400) return `hace ${Math.round(s / 3600)} h`;
    return `hace ${Math.round(s / 86400)} d`;
  };
  let regionNames;
  try { regionNames = new Intl.DisplayNames(["es"], { type: "region" }); } catch {}
  const flag = (cc) => (/^[A-Z]{2}$/.test(cc) ? String.fromCodePoint(...[...cc].map((c) => 0x1f1a5 + c.charCodeAt(0))) : "🌐");
  const country = (cc) => (/^[A-Z]{2}$/.test(cc) ? `${flag(cc)} ${regionNames?.of(cc) ?? cc}` : "🌐 Desconocido");
  const ROUTES = {
    "/": "Inicio", "/buscar": "Buscar", "/explorar": "Explorar", "/portafolio": "Portafolio", "/escanear": "Escanear", "/lote": "Lote",
    "/planes": "Planes", "/privacidad": "Privacidad", "/terminos": "Términos", "/cuenta": "Cuenta", "/ayuda": "Ayuda",
    "/olvide": "Olvidé contraseña", "/restablecer": "Restablecer", "/card/[id]": "Ficha de carta", "/set/[id]": "Página de set", otra: "Otra",
  };
  const route = (r) => ROUTES[r] ?? r;
  const DEVICE = { celular: "📱 Celular", tableta: "📱 Tableta", escritorio: "💻 Computadora" };
  const SEARCH = /^(google|bing|duckduckgo|yahoo|ecosia|search\.brave|yandex|baidu)\b|\.google\./;
  const SOCIAL = /(facebook|instagram|t\.co$|x\.com|twitter|tiktok|youtube|reddit|whatsapp|discord|pinterest|threads|telegram|linktr)/;
  const kind = (s) => (s === "Directo" ? "Directo" : SEARCH.test(s) ? "Buscadores" : SOCIAL.test(s) ? "Redes sociales" : "Otros sitios");

  // ---------- tooltip ----------
  const tip = $("#tip");
  document.addEventListener("mousemove", (e) => {
    const t = e.target.closest?.("[data-tip]");
    if (!t) { tip.hidden = true; return; }
    tip.textContent = t.dataset.tip;
    tip.hidden = false;
    const x = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8);
    tip.style.left = `${x}px`;
    tip.style.top = `${e.clientY + 14}px`;
  });

  // ---------- piezas ----------
  const card = (cls, title, body) => `<div class="card ${cls}">${title ? `<h2>${esc(title)}</h2>` : ""}${body}</div>`;
  const stat = (cls, title, value, sub = "") => card(cls, title, `<div class="stat">${value}</div>${sub ? `<div class="sub">${sub}</div>` : ""}`);

  function hbars(rows, label, value, fmt = n) {
    if (!rows.length) return `<p class="muted">Sin datos todavía.</p>`;
    const max = Math.max(...rows.map(value), 1);
    return `<div class="bars">${rows.map((r) => `<div class="bar-row" data-tip="${esc(`${label(r)}: ${fmt(value(r))}`)}">
      <span class="lbl">${esc(label(r))}</span><span class="track"><div class="fill" style="width:${(value(r) / max) * 100}%"></div></span>
      <span class="val">${fmt(value(r))}</span></div>`).join("")}</div>`;
  }

  /** Barras verticales (apiladas si hay varias series). series: [{key,label,color}] */
  function vbars(rows, series, xLabel, tipText, { height = 200, every = 1, W = 1360 } = {}) {
    if (!rows.length) return `<p class="muted">Sin datos todavía.</p>`;
    const H = height, padL = 40, padB = 22, padT = 8;
    const totals = rows.map((r) => series.reduce((a, s) => a + (r[s.key] ?? 0), 0));
    const max = niceMax(Math.max(...totals, 1));
    const bw = (W - padL) / rows.length;
    const gap = Math.min(4, bw * 0.25);
    const y = (v) => H - padB - ((H - padB - padT) * v) / max;
    let out = "";
    for (let i = 0; i <= 4; i++) {
      const v = (max / 4) * i;
      out += `<line class="grid-line" x1="${padL}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text x="${padL - 6}" y="${y(v) + 4}" text-anchor="end">${n(Math.round(v))}</text>`;
    }
    rows.forEach((r, i) => {
      const x = padL + i * bw + gap / 2;
      let base = 0;
      series.forEach((s, si) => {
        const v = r[s.key] ?? 0;
        if (v > 0) {
          const top = si === series.length - 1 || series.slice(si + 1).every((t) => !(r[t.key] > 0));
          const h = y(base) - y(base + v) - (base > 0 ? 2 : 0);
          out += `<rect x="${x}" y="${y(base + v)}" width="${bw - gap}" height="${Math.max(h, 1)}" fill="${s.color}" ${top ? `rx="3"` : ""}/>`;
        }
        base += v;
      });
      out += `<rect x="${padL + i * bw}" y="${padT}" width="${bw}" height="${H - padB - padT}" fill="transparent" data-tip="${esc(tipText(r))}"/>`;
      if (i % every === 0) out += `<text x="${x + (bw - gap) / 2}" y="${H - 6}" text-anchor="middle">${esc(xLabel(r))}</text>`;
    });
    const legend = series.length > 1 ? `<div class="legend">${series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.label)}</span>`).join("")}</div>` : "";
    return `${legend}<svg viewBox="0 0 ${W} ${H}">${out}</svg>`;
  }
  function niceMax(v) {
    const p = 10 ** Math.floor(Math.log10(v));
    for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
    return v;
  }

  function heatmap(cells) {
    const days = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
    const m = new Map(cells.map((c) => [`${c.dow}-${c.hour}`, c.views]));
    const max = Math.max(...cells.map((c) => c.views), 1);
    const W = 660, cw = (W - 40) / 24, ch = 24;
    let out = "";
    for (let d = 1; d <= 7; d++) {
      out += `<text x="34" y="${(d - 1) * ch + 15}" text-anchor="end">${days[d - 1]}</text>`;
      for (let h = 0; h < 24; h++) {
        const v = m.get(`${d}-${h}`) ?? 0;
        const a = v ? 0.15 + 0.85 * (v / max) : 0;
        out += `<rect x="${40 + h * cw}" y="${(d - 1) * ch}" width="${cw - 2}" height="${ch - 2}" rx="3" fill="${v ? `rgba(51,140,237,${a.toFixed(2)})` : "var(--seq-0)"}" data-tip="${days[d - 1]} ${h}:00 · ${n(v)} vistas"/>`;
      }
    }
    for (let h = 0; h < 24; h += 3) out += `<text x="${40 + h * cw + cw / 2}" y="${7 * ch + 12}" text-anchor="middle">${h}h</text>`;
    return `<svg viewBox="0 0 ${W} ${7 * ch + 16}">${out}</svg>`;
  }

  function table(rows, cols) {
    if (!rows.length) return `<p class="muted">Nada aquí.</p>`;
    return `<div class="scroll"><table><thead><tr>${cols.map((c) => `<th class="${c.n ? "n" : ""}">${esc(c.h)}</th>`).join("")}</tr></thead>
      <tbody>${rows.map((r) => `<tr>${cols.map((c) => `<td class="${c.n ? "n" : ""} ${c.wrap ? "wrap" : ""}">${c.html ? c.v(r) : esc(c.v(r))}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  }

  async function get(path) {
    const r = await fetch(path, { credentials: "same-origin" });
    if (r.status === 401) { location.href = "/"; throw new Error("sesión"); }
    if (!r.ok) throw new Error(await r.text());
    return r.json();
  }
  const days = () => Number($("#days").value);
  const notReady = `<div class="card c12"><p>La tabla de visitas detalladas todavía no existe en la base. Aparece en cuanto se publique el cambio del sitio (la migración 025). Mientras, Tráfico enseña el conteo diario que ya había.</p></div>`;

  // ---------- secciones ----------
  const render = {
    async vivo(el) {
      const d = await get("/api/live");
      if (!d.ready) { el.innerHTML = notReady; return; }
      const mins = [];
      const byT = new Map(d.minutes.map((m) => [Number(m.t), m]));
      const now = Math.floor(Date.now() / 60000) * 60000;
      for (let t = now - 29 * 60000; t <= now; t += 60000) mins.push({ t, views: byT.get(t)?.views ?? 0, visitors: byT.get(t)?.visitors ?? 0 });
      const places = Object.values(d.where.reduce((a, w) => { (a[w.country] ??= { country: w.country, visitors: 0 }).visitors += w.visitors; return a; }, {}));
      const devs = Object.values(d.where.reduce((a, w) => { (a[w.device] ??= { device: w.device, visitors: 0 }).visitors += w.visitors; return a; }, {}));
      el.innerHTML = `<div class="grid">
        ${card("c4", "En el sitio ahora", `<div class="stat big"><span class="pulse"></span>${n(d.now.v5)}</div><div class="sub">personas en los últimos 5 min · ${n(d.now.views5)} vistas</div>`)}
        ${stat("c4", "Últimos 30 min", n(d.now.v30), "personas distintas")}
        ${stat("c4", "Hoy (CDMX)", n(d.now.today), `personas · ${n(d.now.todayViews)} vistas`)}
      </div><div class="grid">
        ${card("c8", "Vistas por minuto (30 min)", vbars(mins, [{ key: "views", label: "Vistas", color: "var(--s1)" }], (m) => new Date(m.t).toLocaleTimeString("es-MX", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }), (m) => `${new Date(m.t).toLocaleTimeString("es-MX", { timeZone: TZ, hour: "2-digit", minute: "2-digit" })}\n${n(m.views)} vistas · ${n(m.visitors)} personas`, { height: 180, every: 5, W: 900 }))}
        ${card("c4", "Qué están viendo", hbars(d.pages, (r) => route(r.route), (r) => r.visitors))}
      </div><div class="grid">
        ${card("c4", "Desde dónde", hbars(places, (r) => country(r.country), (r) => r.visitors))}
        ${card("c4", "Dispositivo", hbars(devs, (r) => DEVICE[r.device] ?? r.device, (r) => r.visitors))}
        ${card("c4", "Últimas vistas", table(d.feed.slice(0, 12), [
          { h: "Hora", v: (r) => hm(r.ts) },
          { h: "Página", v: (r) => route(r.route) },
          { h: "", v: (r) => `${flag(r.country)} ${r.device === "escritorio" ? "💻" : "📱"}${r.is_new ? " 🆕" : ""}${r.logged ? " 👤" : ""}` },
        ]))}
      </div><p class="muted small">Se actualiza cada 10 s. 🆕 = primera vez en el sitio · 👤 = con sesión iniciada. "Personas" = navegadores distintos (huella anónima de un día).</p>`;
    },

    async trafico(el) {
      const d = await get(`/api/traffic?days=${days()}`);
      const daily = d.daily.map((r) => ({ ...r, recurrentes: Math.max((r.visitors ?? 0) - (r.nuevos ?? 0), 0) }));
      const lbl = (r) => r.day.slice(8) + "/" + r.day.slice(5, 7);
      const every = Math.ceil(daily.length / 15);
      let html = "";
      if (d.ready) {
        const t = d.totals;
        const kinds = Object.entries(d.sources.reduce((a, s) => { const k = kind(s.source); a[k] = (a[k] ?? 0) + s.visitors; return a; }, {})).map(([k, v]) => ({ k, v })).sort((a, b) => b.v - a.v);
        const totalAccounts = daily.reduce((a, r) => a + r.cuentas, 0);
        html += `<div class="grid">
          ${stat("c3", `Visitas (${d.days} d)`, n(t.visitors), "una persona en un día = 1 visita")}
          ${stat("c3", "Visitantes nuevos", n(t.nuevos), `${pct(t.nuevos, t.visitors)} de las visitas`)}
          ${stat("c3", "Páginas vistas", n(t.views), `${t.pages_per_visit} por visita`)}
          ${stat("c3", "Cuentas creadas", n(totalAccounts), `${pct(totalAccounts, t.nuevos)} de los nuevos`)}
        </div><div class="grid">
          ${card("c12", "Visitas por día", vbars(daily, [
            { key: "recurrentes", label: "Ya habían venido", color: "var(--s1)" },
            { key: "nuevos", label: "Nuevos", color: "var(--s2)" },
          ], lbl, (r) => `${r.day}\n${n(r.visitors)} personas (${n(r.nuevos)} nuevas)\n${n(r.views)} vistas\n${n(r.con_cuenta)} con sesión · ${n(r.cuentas)} cuentas creadas`, { every }))}
        </div><div class="grid">
          ${card("c6", "Por hora (CDMX)", vbars(d.hours.length ? Array.from({ length: 24 }, (_, h) => d.hours.find((x) => x.hour === h) ?? { hour: h, today: 0, avg: 0 }) : [], [{ key: "avg", label: "Promedio por día", color: "var(--s1)" }], (r) => `${r.hour}`, (r) => `${r.hour}:00–${r.hour}:59\nPromedio: ${r.avg} vistas/día\nHoy: ${n(r.today)}`, { every: 2, W: 660 }))}
          ${card("c6", "Día y hora (CDMX)", heatmap(d.weekdays))}
        </div><div class="grid">
          ${card("c4", "De dónde llegan", hbars(kinds, (r) => r.k, (r) => r.v))}
          ${card("c4", "Sitios que mandan visitas", hbars(d.sources.filter((s) => s.source !== "Directo").slice(0, 15), (r) => r.source, (r) => r.visitors))}
          ${card("c4", "Países", hbars(d.countries.slice(0, 15), (r) => country(r.k), (r) => r.visitors))}
        </div><div class="grid">
          ${card("c4", "Páginas más vistas", hbars(d.routes.slice(0, 15), (r) => route(r.route), (r) => r.views))}
          ${card("c4", "Dispositivo", hbars(d.devices, (r) => DEVICE[r.k] ?? r.k, (r) => r.visitors))}
          ${card("c4", "Idioma del navegador", hbars(d.langs.slice(0, 10), (r) => r.k, (r) => r.visitors))}
        </div>`;
      } else {
        html += notReady + `<div class="grid">
          ${card("c12", "Vistas por día", vbars(daily, [{ key: "views", label: "Vistas", color: "var(--s1)" }], lbl, (r) => `${r.day}\n${n(r.views)} vistas\n${n(r.cuentas)} cuentas creadas`, { every }))}
          ${card("c6", "Páginas más vistas", hbars(d.routes.slice(0, 15), (r) => route(r.route), (r) => r.views))}
        </div>`;
      }
      html += `<div class="grid">${card("c12", "Tabla por día", table([...daily].reverse(), [
        { h: "Día", v: (r) => r.day }, { h: "Personas", n: 1, v: (r) => n(r.visitors) }, { h: "Nuevas", n: 1, v: (r) => n(r.nuevos) },
        { h: "Con sesión", n: 1, v: (r) => n(r.con_cuenta) }, { h: "Vistas", n: 1, v: (r) => n(r.views) }, { h: "Cuentas creadas", n: 1, v: (r) => n(r.cuentas) },
      ]))}</div>`;
      el.innerHTML = html;
    },

    async usuarios(el) {
      const d = await get("/api/users");
      const t = d.totals;
      el.innerHTML = `<div class="grid">
        ${stat("c3", "Usuarios", n(t.total), `${n(t.pagan)} con plan de pago`)}
        ${stat("c3", "Nuevos", n(t.d1), `hoy · ${n(t.d7)} en 7 d · ${n(t.d30)} en 30 d`)}
        ${stat("c3", "Activos (7 d)", n(t.entraron_7d), `iniciaron sesión · ${n(t.con_sesion)} con sesión abierta`)}
        ${stat("c3", "Con portafolio", n(t.con_portafolio), `${n(t.cartas_guardadas)} cartas guardadas en total`)}
      </div><div class="grid">${card("c12", "Últimos 100 registros", table(d.latest, [
        { h: "#", n: 1, v: (r) => r.id }, { h: "Correo", v: (r) => r.email }, { h: "Nombre", v: (r) => r.name ?? "" },
        { h: "Plan", html: 1, v: (r) => `<span class="badge">${esc(r.plan)}</span>` }, { h: "Se registró", v: (r) => dt(r.created_at) },
        { h: "Última sesión", v: (r) => ago(r.ultima_sesion) }, { h: "Portafolios", n: 1, v: (r) => n(r.portafolios) }, { h: "Cartas", n: 1, v: (r) => n(r.cartas) },
      ]))}</div>`;
    },

    async catalogo(el, fresh) {
      el.innerHTML = `<p class="muted">Contando cartas (puede tardar unos segundos)…</p>`;
      const d = await get(`/api/catalog${fresh ? "?fresh=1" : ""}`);
      const sum = (k) => d.games.reduce((a, g) => a + g[k], 0);
      const cards = sum("cartas");
      el.innerHTML = `<div class="grid">
        ${stat("c3", "Cartas", n(cards), `${n(sum("sellado"))} productos sellados aparte`)}
        ${card("c3", "Con precio de venta", `<div class="stat">${pct(sum("con_precio"), cards)}</div><div class="sub">${n(sum("con_precio"))} cartas</div><div class="meter"><div style="width:${pct(sum("con_precio"), cards)}"></div></div>`)}
        ${card("c3", "Sin precio", `<div class="stat">${n(sum("sin_precio"))}</div><div class="sub">+ ${n(sum("solo_listado"))} solo con precio listado ⚠</div>`)}
        ${card("c3", "Sin PSA (ni 10 ni 9)", `<div class="stat">${n(sum("sin_psa"))}</div><div class="sub">${n(sum("psa10"))} con PSA 10 · ${n(sum("psa9"))} con PSA 9</div>`)}
      </div><div class="grid">${card("c12", "Por juego", table(d.games, [
        { h: "Juego", v: (r) => r.game }, { h: "Cartas", n: 1, v: (r) => n(r.cartas) },
        { h: "Con precio", n: 1, v: (r) => `${n(r.con_precio)} (${pct(r.con_precio, r.cartas)})` },
        { h: "Solo listado ⚠", n: 1, v: (r) => n(r.solo_listado) }, { h: "Sin precio", n: 1, v: (r) => n(r.sin_precio) },
        { h: "PSA 10", n: 1, v: (r) => n(r.psa10) }, { h: "PSA 9", n: 1, v: (r) => n(r.psa9) }, { h: "Sin PSA", n: 1, v: (r) => n(r.sin_psa) },
        { h: "Sellado", n: 1, v: (r) => n(r.sellado) }, { h: "Sellado sin precio", n: 1, v: (r) => n(r.sellado_sin_precio) },
      ]))}</div><div class="grid">
        ${card("c6", "En portafolios y sin precio", table(d.portfolioNoPrice, [
          { h: "Carta", wrap: 1, v: (r) => `${r.name}${r.number ? ` · ${r.number}` : ""}` }, { h: "Juego / set", wrap: 1, v: (r) => `${r.game} · ${r.set}` },
          { h: "Usuarios", n: 1, v: (r) => n(r.usuarios) }, { h: "Copias", n: 1, v: (r) => n(r.copias) },
        ]))}
        ${card("c6", "Las más caras sin PSA 10 (≥ US$20)", table(d.valuableNoPsa, [
          { h: "Carta", wrap: 1, v: (r) => `${r.name}${r.number ? ` · ${r.number}` : ""}` }, { h: "Juego / set", wrap: 1, v: (r) => `${r.game} · ${r.set}` },
          { h: "Precio", n: 1, v: (r) => usd(r.precio) },
        ]))}
      </div><p class="muted small">Contado ${ago(d.at)} (se guarda 10 min porque son cientos de miles de cartas). <button id="recount">Contar de nuevo</button></p>`;
      $("#recount").onclick = () => render.catalogo(el, true).catch((e) => fail(el, e));
    },

    async salud(el) {
      const d = await get("/api/health");
      const gb = d.db.bytes / 1024 ** 3;
      const cls = gb > 0.9 ? "bad" : gb > 0.75 ? "warn" : "ok";
      el.innerHTML = `<div class="grid">
        ${card("c4", "Base de datos (Neon gratis: 1 GB)", `<div class="stat ${cls}">${gb.toFixed(2)} GB</div><div class="meter"><div style="width:${Math.min(gb * 100, 100)}%"></div></div>
          <div class="sub">${hbars(d.tables, (r) => r.tabla, (r) => r.bytes, (b) => `${Math.round(b / 1024 ** 2)} MB`)}</div>`)}
        ${card("c4", "eBay", `<div class="stat">${n(d.ebay.leidas_7d)}</div><div class="sub">cartas leídas en 7 días · ${n(d.ebay.en_cola)} en cola · ${n(d.ebay.bloqueadas)} bloqueadas<br>Última lectura: ${ago(d.ebay.ultima)}</div>`)}
        ${card("c4", "Mensajes de ayuda sin responder", d.support.length ? table(d.support, [
          { h: "Fecha", v: (r) => dt(r.created_at) }, { h: "Correo", v: (r) => r.email }, { h: "Tema", v: (r) => r.topic }, { h: "Mensaje", wrap: 1, v: (r) => r.message },
        ]) : `<div class="stat ok">0</div><div class="sub">Todo respondido.</div>`)}
      </div><div class="grid">
        ${card("c6", "Últimas corridas (sync, eBay, respaldos…)", table(d.syncs, [
          { h: "Trabajo", v: (r) => r.source },
          { h: "Estado", html: 1, v: (r) => `<span class="${r.status === "ok" ? "ok" : r.status === "running" ? "warn" : "bad"}">${r.status === "ok" ? "✓ ok" : r.status === "running" ? "… corriendo" : "✕ " + esc(r.status)}</span>` },
          { h: "Empezó", v: (r) => `${dt(r.started_at)} (${ago(r.started_at)})` }, { h: "Duró", n: 1, v: (r) => (r.segundos != null ? `${Math.round(r.segundos / 60)} min` : "—") },
          { h: "Error", wrap: 1, v: (r) => r.error ?? "" },
        ]))}
        ${card("c6", "Errores del sitio (7 días)", table(d.errors, [
          { h: "Última vez", v: (r) => ago(r.last_seen) }, { h: "Dónde", v: (r) => `${r.source}${r.route ? " " + r.route : ""}` },
          { h: "Veces", n: 1, v: (r) => n(r.count) }, { h: "Mensaje", wrap: 1, v: (r) => r.message },
        ]))}
      </div>`;
    },

    async precios(el) {
      const d = await get("/api/pricing?limit=300");
      const source = (s) => s === "pricecharting" ? "PriceCharting" : s === "ebay" ? "eBay" : s === "tcgplayer" ? "TCGplayer" : s;
      el.innerHTML = `<div class="grid">
        ${stat("c4", "Decisiones guardadas", n(d.decisions.length), "últimas 300")}
        ${stat("c4", "Errores pendientes", n(d.errors.length), "scraping y procesamiento")}
      </div><div class="grid"><div class="card c12"><h2>Qué precio ganó y por qué</h2>${table(d.decisions, [
        { h: "Carta", wrap: 1, v: (r) => `${r.name}${r.number ? ` · ${r.number}` : ""}` },
        { h: "Juego / set", wrap: 1, v: (r) => `${r.game} · ${r.set_name}` },
        { h: "Variante", v: (r) => r.sub_type },
        { h: "Ganador", v: (r) => `${source(r.winner_source)} · ${usd(r.winner_price)}` },
        { h: "Fecha", v: (r) => r.winner_date ?? "—" },
        { h: "Motivo", wrap: 1, v: (r) => r.reason },
        { h: "Decidido", v: (r) => ago(r.decided_at) },
      ])}</div></div><div class="grid"><div class="card c12"><h2>Errores pendientes</h2>${table(d.errors, [
        { h: "Carta", wrap: 1, v: (r) => `${r.name}${r.product_id ? ` (#${r.product_id})` : ""}` },
        { h: "Fuente", v: (r) => `${r.source} · ${r.stage}` },
        { h: "Mensaje", wrap: 1, v: (r) => r.message },
        { h: "Fecha", v: (r) => dt(r.created_at) },
      ])}</div></div>`;
    },
  };

  // ---------- pestañas y refresco ----------
  let current = "vivo", timer = null;
  const REFRESH = { vivo: 10_000, trafico: 60_000, usuarios: 60_000, salud: 60_000, catalogo: 0, precios: 30_000 };
  function fail(el, e) {
    if (e.message === "sesión") return;
    el.innerHTML = `<div class="card err">No se pudo cargar: ${esc(e.message)}</div>`;
  }
  async function load() {
    clearTimeout(timer);
    const el = document.getElementById(current);
    try {
      await render[current](el);
      $("#updated").textContent = `Actualizado ${new Date().toLocaleTimeString("es-MX", { timeZone: TZ })}`;
    } catch (e) { fail(el, e); }
    if (REFRESH[current] && !document.hidden) timer = setTimeout(load, REFRESH[current]);
  }
  document.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll(".tabs button, .tab").forEach((x) => x.classList.remove("on"));
    b.classList.add("on");
    current = b.dataset.tab;
    document.getElementById(current).classList.add("on");
    location.hash = current;
    load();
  }));
  $("#days").addEventListener("change", load);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
  const fromHash = location.hash.slice(1);
  if (render[fromHash]) document.querySelector(`.tabs button[data-tab="${fromHash}"]`).click();
  else load();
}
