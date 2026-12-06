// Imagen de portada de un set.
// - Sets de TCGplayer: la de "Latest Sets" en su sitio. Su CDN la guarda como set_icon/<groupId><nombre sin espacios
//   ni signos>.png, p. ej. 24831ME06DeltaReign.png para "ME06: Delta Reign". No todos la tienen: la app cae a la
//   imagen de siempre si no carga.
// - Sets japoneses oficiales: la foto del producto en su sitio oficial (sets.cover_url, ver sync/jp-covers.ts).
//   Sin ella (promos, cartas de eventos), la API manda `fan`: hasta 6 cartas del set para el abanico de 3.
// Igual que SET_OFFSET en sync/jp-onepiece.ts (no se importa para no meter el sync en la API).
const SET_OFFSET = 1_400_000_000;

export function setBanner(id: number, name: string, cover?: string | null): string | null {
  // Los sets japoneses oficiales (ids desde SET_OFFSET) no son grupos de TCGplayer.
  if (id >= SET_OFFSET) return cover ?? null;
  const slug = name.normalize("NFD").replace(/[^A-Za-z0-9]/g, "");
  return slug ? `https://tcgplayer-cdn.tcgplayer.com/set_icon/${id}${slug}.png` : null;
}

/**
 * Columnas para un select con `sets s`: cover_url y, para sets japoneses sin portada, `fan` con hasta 6 fotos de
 * cartas (las más caras; sin precio, las alternas más nuevas). Va con FAN_JOIN en el from.
 */
export const FAN_COLS = "s.cover_url, fan.images as fan";
export const FAN_JOIN = `left join lateral (
       select array_agg(x.image_url) as images from (
         select p.image_url from products p
         where p.set_id = s.id and p.is_card and p.image_url is not null
         order by p.main_market desc nulls last, p.name like '%(Alternate Art%' desc, p.id desc
         limit 6) x
     ) fan on s.id >= ${SET_OFFSET} and s.cover_url is null`;

/** Agrega banner_url a cada fila con id y name (y quita cover_url, que ya va en banner_url). */
export function withBanner<T extends { id: number; name: string; cover_url?: string | null; fan?: string[] | null }>(rows: T[]) {
  return rows.map(({ cover_url, ...r }) => ({
    ...r,
    banner_url: setBanner(Number(r.id), r.name, cover_url),
    ...(r.fan !== undefined ? { fan: r.fan ?? null } : {}),
  }));
}
