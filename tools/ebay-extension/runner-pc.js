// Corre dentro de una pestaña de pricecharting.com (tu navegador normal). Lee despacio las páginas de los sets japoneses
// que pide MiColector (una cada 10 a 20 segundos) y manda sus filas: id, nombre, precio sin certificar y liga.
// Si PriceCharting pide verificación o responde 403/429, se detiene de inmediato. No se evade nada.
export async function runPcInPage(API, token, limit) {
  const st = { started: new Date().toISOString(), sets: 0, total: 0, rows: 0, matched: 0, priced: 0, capped: 0, failed: 0, stopped: null, finished: false };
  const report = () => chrome.runtime.sendMessage({ type: "avance-pc", status: { ...st } }).catch(() => {});
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const pause = () => sleep(10000 + Math.random() * 10000);
  const post = async (path, body) => {
    const r = await fetch(API + path, { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify({ token, ...body }) });
    if (r.status === 401) throw new Error("el token no es correcto");
    if (!r.ok) throw new Error("MiColector respondió " + r.status);
    return r.json();
  };
  class Blocked extends Error {}
  // Una página de PriceCharting; si es la de verificación (o 403/429), se detiene.
  const load = async (url, init) => {
    const r = await fetch(url, { credentials: "include", ...init })
      .catch(async () => { await sleep(10000); return fetch(url, { credentials: "include", ...init }); });
    const html = await r.text();
    const doc = new DOMParser().parseFromString(html, "text/html");
    const challenge = /challenge-platform|cf-chl|Just a moment|Un momento/i.test(html) && !doc.querySelector("#console-page, #search-results, .home-box, #games_table");
    if (r.status === 403 || r.status === 429 || r.status === 503 || challenge) throw new Blocked("PriceCharting pidió verificación");
    if (!r.ok) throw new Error("PriceCharting respondió " + r.status);
    return doc;
  };
  const rowsOf = (doc) => [...doc.querySelectorAll('[id^="product-"][data-product]')].map((el) => {
    const a = el.querySelector(".title a");
    const href = (a?.getAttribute("href") ?? "").replace(/^https?:\/\/[^/]+/, "").split(/[?#]/)[0];
    return [Number(el.getAttribute("data-product")), (a?.textContent ?? "").replace(/\s+/g, " ").trim(),
      (el.querySelector(".used-price .js-price, .js-price")?.textContent ?? "").trim(), href];
  });

  let slug = null;
  try {
    let q = await (await fetch(API + "/pc/queue?limit=" + Math.min(Math.max(Number(limit) || 40, 1), 300))).json();
    if (q.discover) {
      const slugs = new Set();
      for (const c of q.categories) {
        const doc = await load("/category/" + c);
        for (const a of doc.querySelectorAll('a[href*="/console/"]')) {
          const m = (a.getAttribute("href") ?? "").match(/\/console\/([^/?#]+)/);
          if (m && /japan/i.test(m[1])) slugs.add(decodeURIComponent(m[1]));
        }
        await pause();
      }
      await post("/pc/sets", { slugs: [...slugs] });
      q = await (await fetch(API + "/pc/queue?limit=" + Math.min(Math.max(Number(limit) || 40, 1), 300))).json();
    }
    st.total = q.sets.length;
    report();
    for (const [i, s] of q.sets.entries()) {
      slug = s;
      const base = "/console/" + encodeURIComponent(s);
      let doc = await load(base + "?" + new URLSearchParams({ sort: "model-number", "exclude-hardware": "true" }));
      const rows = rowsOf(doc);
      // "more results »": la siguiente página va por POST con el cursor del formulario.
      for (let page = 0; page < 20; page++) {
        const form = doc.querySelector("form.next_page, form.js-next-page");
        if (!form) break;
        const body = new URLSearchParams();
        for (const inp of form.querySelectorAll("input[name]")) body.set(inp.name, inp.value);
        await pause();
        doc = await load(base, { method: "POST", body });
        const more = rowsOf(doc);
        report();
        if (!more.length) break;
        rows.push(...more);
      }
      // Si MiColector no contesta (red o se tardó), un reintento; si vuelve a fallar, ese set se salta y se sigue.
      let res = {};
      try {
        res = await post("/pc/results", { slug: s, rows });
      } catch (e) {
        if (/token/.test(e.message)) throw e;
        await sleep(5000);
        res = await post("/pc/results", { slug: s, rows }).catch((e2) => { st.failed = (st.failed ?? 0) + 1; st.lastError = e2.message; return {}; });
      }
      st.sets = i + 1;
      st.rows += rows.length;
      st.matched += res.matched ?? 0;
      st.priced += res.priced ?? 0;
      st.capped += res.capped ?? 0;
      report();
      if (i < q.sets.length - 1) await pause();
    }
  } catch (e) {
    if (e instanceof Blocked) {
      st.stopped = `PriceCharting pidió verificación${slug ? " en el set " + (st.sets + 1) : ""}. Me detuve; abre pricecharting.com tú mismo y vuelve a intentarlo otro día.`;
      if (slug) await post("/pc/results", { slug, blocked: true }).catch(() => {});
    } else st.stopped = "error: " + e.message;
  }
  st.finished = true;
  report();
  return st;
}
