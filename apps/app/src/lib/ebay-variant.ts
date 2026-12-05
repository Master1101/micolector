// Igual que variantWords de apps/api/src/ebay.ts: si cambias una, cambia la otra.
/** Palabras de la versión especial de la carta que van en la búsqueda de eBay (vienen en su nombre, casi siempre entre paréntesis):
 *  alterna, manga, judge, energy marker dorado, campeonatos, etc. Así no salen las ventas de la versión normal. */
export function variantWords(name: string, opts: { altArt?: boolean } = {}) {
  const n = name.toLowerCase();
  const out: string[] = [];
  const add = (re: RegExp, word: string) => { if (re.test(n) && !out.includes(word)) out.push(word); };
  if (opts.altArt !== false) add(/alternate art|alt\.? art|parallel/, "Alternate Art");
  add(/\bmanga\b/, "Manga");
  add(/\bwanted\b/, "Wanted");
  add(/\bsp\b|special card/, "SP");
  add(/\bjudge\b/, "Judge");
  add(/\bgold(en)?\b/, "Gold");
  add(/energy marker/, "Energy Marker");
  add(/championship/, "Championship");
  add(/\bwinner\b/, "Winner");
  add(/pre-?release/, "Pre-Release");
  add(/treasure/, "Treasure");
  add(/textured/, "Textured");
  add(/full art/, "Full Art");
  add(/serial|numbered/, "Serial");
  add(/\bstamp(ed)?\b/, "Stamped");
  // Lo que ya está en el nombre sin paréntesis ("Gold Dragon") no se repite.
  const plain = n.replace(/\([^()]*\)/g, " ");
  return out.filter((w) => !plain.includes(w.toLowerCase()));
}

// Igual que eventQuery de apps/api/src/ebay.ts: si cambias una, cambia la otra.
const EVENT_TAG = /event|tournament|championship|champion|winner|finalist|regional|finals?\b|prize|judge|store|release|anniversary|promo|pack\b|ultimate battle|celebration|staff|participation|place\b|limited|selection|campaign|top\s?\d/i;
const ALT_TAG = /alternate art|parallel|alt art/i;
/** Etiqueta de torneo, evento o pack especial sin paréntesis ni años ("1st Anniversary Event Winner"), para la búsqueda de eBay.
 *  Las cartas de un set "... Release Event Cards" llevan "Release Event". */
export function eventQuery(name: string, setName = ""): string[] {
  const tags = [...name.matchAll(/\(([^()]*)\)/g)].map((m) => m[1].trim()).filter((t) => EVENT_TAG.test(t) && !ALT_TAG.test(t));
  if (/release event/i.test(setName) && !tags.some((t) => /release/i.test(t))) tags.push("Release Event");
  return tags
    .map((t) => t.replace(/\b\d{2,4}\s?-\s?\d{2,4}\b|\b(19|20)\d{2}\b/g, " ").replace(/[^\p{L}\p{N}.]+/gu, " ").replace(/\s+/g, " ").trim())
    .filter(Boolean);
}
