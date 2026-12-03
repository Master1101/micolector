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
