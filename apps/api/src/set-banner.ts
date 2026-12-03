// Imagen de portada de un set en TCGplayer (la de "Latest Sets" en su sitio). Su CDN la guarda como
// set_icon/<groupId><nombre sin espacios ni signos>.png, p. ej. 24831ME06DeltaReign.png para "ME06: Delta Reign".
// No todos los sets la tienen: la app cae a la imagen de siempre si no carga.
// Igual que SET_OFFSET en sync/jp-onepiece.ts (no se importa para no meter el sync en la API).
const SET_OFFSET = 1_400_000_000;

export function setBanner(id: number, name: string): string | null {
  // Los sets japoneses oficiales (ids desde SET_OFFSET) no son grupos de TCGplayer.
  if (id >= SET_OFFSET) return null;
  const slug = name.normalize("NFD").replace(/[^A-Za-z0-9]/g, "");
  return slug ? `https://tcgplayer-cdn.tcgplayer.com/set_icon/${id}${slug}.png` : null;
}

/** Agrega banner_url a cada fila con id y name. */
export function withBanner<T extends { id: number; name: string }>(rows: T[]): (T & { banner_url: string | null })[] {
  return rows.map((r) => ({ ...r, banner_url: setBanner(Number(r.id), r.name) }));
}
