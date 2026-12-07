// Links con nombre para buscadores: /card/123-charizard-ex-obsidian-flames, /set/45-obsidian-flames,
// /precios/pokemon. El número de adelante es lo que vale (la app y la API leen solo ese); el texto es para
// Google y para quien ve el link. La API tiene una copia igual (apps/api/src/slug.ts) y una prueba revisa que
// den lo mismo: si cambias esto, cambia las dos.

/** "Pokémon: Rojo/Azul (Japón)" → "pokemon-rojo-azul-japon". Sin acentos ni símbolos, máximo `max` letras. */
export function slugify(text: string, max = 80): string {
  const s = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/&/g, " and ").replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  return (cut.includes("-") ? cut.slice(0, cut.lastIndexOf("-")) : cut).replace(/-+$/, "");
}

const join = (id: number, slug: string) => (slug ? `${id}-${slug}` : String(id));

/** Link de una carta: nombre y set ("/card/123-charizard-ex-obsidian-flames"). */
export const cardPath = (c: { id: number; name: string; set_name: string | null }) =>
  `/card/${join(c.id, slugify(`${c.name} ${c.set_name ?? ""}`, 90))}`;

/** Link de un set ("/set/45-obsidian-flames"). */
export const setPath = (s: { id: number; name: string }) => `/set/${join(s.id, slugify(s.name))}`;

/** Parte del link de un juego: sin "Card Game"/"TCG" ("One Piece Card Game (Japón)" → "one-piece-japon"). */
export const gameSlug = (name: string) =>
  slugify(name.replace(/\b(trading )?card game\b|\btcg\b/gi, " "));

/** Página de precios de un juego ("/precios/pokemon"). */
export const gamePath = (name: string) => `/precios/${gameSlug(name)}`;

/** El id al inicio de "123-charizard…" (o NaN). */
export const idOf = (param: string | string[] | undefined) => parseInt(String(Array.isArray(param) ? param[0] : param ?? ""), 10);
