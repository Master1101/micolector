// Se inyecta en una pestaña de www.ebay.com para leer UNA búsqueda de vendidas con tu sesión (misma lectura que
// scripts/ebay-navegador.js). Es corta a propósito: si Edge duerme o recarga la pestaña, la extensión la vuelve a abrir.
export async function readOne(url) {
  const txt = (el, sel) => (el.querySelector(sel)?.textContent ?? "").replace(/\s+/g, " ").trim();
  const r = await fetch(url, { credentials: "include" });
  const html = await r.text();
  const challenge = /captcha|splashui\/challenge|Pardon Our Interruption|Security Measure/i.test(html) && !/srp-results/.test(html);
  if (r.status === 403 || r.status === 429 || /signin\.ebay\./.test(r.url)) return { blocked: /signin/.test(r.url) ? "signin" : "verify", status: r.status };
  if (/splashui/.test(r.url) || challenge) return { blocked: "verify", status: r.status };
  const doc = new DOMParser().parseFromString(html, "text/html");
  const cards = [...doc.querySelectorAll("li.s-card, li.s-item")].slice(0, 60).map((li) => [
    txt(li, ".s-card__title, .s-item__title"),
    txt(li, ".s-card__price, .s-item__price"),
    txt(li, ".s-card__caption, .s-item__caption, .s-item__title--tag"),
  ]);
  return { cards };
}
