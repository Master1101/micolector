// Corre dentro de la pestaña de ebay.com (misma sesión que usas tú). Es la misma lectura que scripts/ebay-navegador.js,
// pero más lenta: una búsqueda cada 15 a 25 segundos. Si eBay pide captcha o sesión, se detiene de inmediato.
export async function runInPage(API, token, limit) {
  const st = { started: new Date().toISOString(), done: 0, total: 0, withSales: 0, empty: 0, sent: 0, stopped: null, finished: false };
  const report = () => chrome.runtime.sendMessage({ type: "avance", status: { ...st } }).catch(() => {});
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const txt = (el, sel) => (el.querySelector(sel)?.textContent ?? "").replace(/\s+/g, " ").trim();
  const send = async (results) => {
    if (!results.length) return;
    const r = await fetch(API + "/ebay/results", { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify({ token, results }) });
    if (r.status === 401) throw new Error("el token no es correcto");
    if (!r.ok) throw new Error("MiColector respondió " + r.status);
    st.sent += results.length;
  };
  try {
    const q = await fetch(API + "/ebay/queue?limit=" + Math.min(Math.max(Number(limit) || 60, 1), 600));
    const { items } = await q.json();
    st.total = items.length;
    report();
    let batch = [];
    // Cada carta de la fila es opaca: se regresa tal cual lo que la identifica (product_id, lang y grade si viene).
    const key = (it) => ({ product_id: it.product_id, lang: it.lang, ...(it.grade ? { grade: it.grade } : {}) });
    for (const [i, it] of items.entries()) {
      const r = await fetch(it.url, { credentials: "include" });
      const html = await r.text();
      const challenge = /captcha|splashui\/challenge|Pardon Our Interruption|Security Measure/i.test(html) && !/srp-results/.test(html);
      if (r.status === 403 || r.status === 429 || /signin\.ebay\.|splashui/.test(r.url) || challenge) {
        batch.push({ ...key(it), blocked: true });
        st.stopped = /signin/.test(r.url)
          ? "eBay pidió iniciar sesión. Entra a eBay en este navegador y vuelve a encender la extensión."
          : `eBay pidió verificación en la carta ${i + 1}. Me detuve; espera unos días antes de volver a encenderla.`;
        break;
      }
      const doc = new DOMParser().parseFromString(html, "text/html");
      const cards = [...doc.querySelectorAll("li.s-card, li.s-item")].slice(0, 60).map((li) => [
        txt(li, ".s-card__title, .s-item__title"),
        txt(li, ".s-card__price, .s-item__price"),
        txt(li, ".s-card__caption, .s-item__caption, .s-item__title--tag"),
      ]);
      if (cards.length) st.withSales++; else st.empty++;
      batch.push({ ...key(it), cards });
      st.done = i + 1;
      report();
      if (batch.length >= 5) { await send(batch); batch = []; }
      if (i < items.length - 1) await sleep(15000 + Math.random() * 10000);
    }
    await send(batch);
  } catch (e) {
    st.stopped = st.stopped ?? "error: " + e.message;
  }
  st.finished = true;
  report();
  return st;
}
