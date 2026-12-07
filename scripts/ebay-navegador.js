// Ventas de eBay desde el navegador de Claude, con la sesión de eBay del proyecto (eBay pide sesión para ver vendidas).
// Se corre como una sola expresión en una pestaña de https://www.ebay.com con la sesión iniciada.
// El token va una vez en localStorage de ebay.com: localStorage.setItem("micolector_ebay_token", "<EBAY_INGEST_TOKEN>").
// Lee la fila de TCG Hits (hasta 120 cartas, unos 16 min), busca cada carta despacio (6 a 10 s) y manda lo leído en tandas de 5.
// Si eBay pide captcha o iniciar sesión, se detiene: no se evade nada. Corre en segundo plano; el avance queda en
// window.__micolector (consúltalo con otra expresión).
(() => {
  const API = "https://micolector.ogcmaster11.workers.dev/api";
  const LIMIT = 120;
  const st = (window.__micolector = { started: new Date().toISOString(), done: 0, total: 0, sent: [], stopped: null, finished: false });
  const token = localStorage.getItem("micolector_ebay_token");
  if (!token) { st.stopped = "falta el token en localStorage"; st.finished = true; return st; }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const txt = (el, sel) => (el.querySelector(sel)?.textContent ?? "").replace(/\s+/g, " ").trim();
  const send = async (results) => {
    if (!results.length) return;
    const body = JSON.stringify({ token, results });
    try {
      const r = await fetch(API + "/ebay/results", { method: "POST", headers: { "content-type": "text/plain" }, body });
      st.sent.push(await r.json().catch(() => ({ status: r.status })));
    } catch {
      // Sin CORS: se manda igual, solo que no vemos la respuesta.
      await fetch(API + "/ebay/results", { method: "POST", mode: "no-cors", headers: { "content-type": "text/plain" }, body });
      st.sent.push({ opaque: results.length });
    }
  };
  (async () => {
    try {
      const { items } = await (await fetch(API + "/ebay/queue?limit=" + LIMIT)).json();
      st.total = items.length;
      let batch = [];
      for (const [i, it] of items.entries()) {
        const r = await fetch(it.url, { credentials: "include" });
        const html = await r.text();
        const challenge = /captcha|splashui\/challenge|Pardon Our Interruption|Security Measure/i.test(html) && !/srp-results/.test(html);
        if (r.status === 403 || r.status === 429 || /signin\.ebay\.|splashui/.test(r.url) || challenge) {
          batch.push({ product_id: it.product_id, lang: it.lang, blocked: true });
          st.stopped = `eBay pidió verificación o sesión en la carta ${i + 1} (${r.status} ${r.url.slice(0, 80)})`;
          break;
        }
        const doc = new DOMParser().parseFromString(html, "text/html");
        const cards = [...doc.querySelectorAll("li.s-card, li.s-item")].slice(0, 60).map((li) => [
          txt(li, ".s-card__title, .s-item__title"),
          txt(li, ".s-card__price, .s-item__price"),
          txt(li, ".s-card__caption, .s-item__caption, .s-item__title--tag"),
        ]);
        batch.push({ product_id: it.product_id, lang: it.lang, cards });
        st.done = i + 1;
        if (batch.length >= 5) { await send(batch); batch = []; }
        if (i < items.length - 1) await sleep(6000 + Math.random() * 4000);
      }
      await send(batch);
    } catch (e) {
      st.stopped = "error: " + e.message;
    }
    st.finished = true;
  })();
  return "corriendo";
})()
