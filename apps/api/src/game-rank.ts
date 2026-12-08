// Orden de los juegos por popularidad en el mercado (ventas y jugadores en 2025-2026, con peso en México).
// Las tablas propias aún no dicen qué juego se busca más (page_views cuenta páginas, no juegos), así que
// se usa este orden; los juegos que no estén en la lista van al final, por número de productos.
const ORDER: RegExp[] = [
  /^pok[eé]mon$/i,
  /^one piece(?!.*jap)/i,
  /^magic/i,
  /^yu-?gi-?oh/i,
  /lorcana/i,
  /^pok[eé]mon.*jap/i,
  /^one piece.*jap/i,
  /^riftbound/i,
  /fusion world(?!.*jap)/i,
  /^star wars/i,
  /^digimon(?!.*jap)/i,
  /^flesh and blood/i,
  /^union arena(?!.*jap)/i,
  /^gundam(?!.*jap)/i,
  /^dragon ball super ccg/i,
  /^weiss/i,
  /^final fantasy/i,
  /^sorcery/i,
  /vanguard/i,
  /^shadowverse/i,
  /^union arena.*jap/i,
  /fusion world.*jap/i,
  /^digimon.*jap/i,
  /^gundam.*jap/i,
  /^kayou/i,
  /^force of will/i,
];

/** Lugar del juego en ORDER (o un número grande si no está). */
export function gameRank(name: string): number {
  const i = ORDER.findIndex((re) => re.test(name.trim()));
  return i < 0 ? ORDER.length : i;
}

/** Ordena juegos por popularidad; empate (o fuera de la lista) por productos y luego nombre. */
export function byPopularity<T extends { name: string; products?: number }>(games: T[]): T[] {
  return [...games].sort((a, b) =>
    gameRank(a.name) - gameRank(b.name) || (b.products ?? 0) - (a.products ?? 0) || a.name.localeCompare(b.name));
}
