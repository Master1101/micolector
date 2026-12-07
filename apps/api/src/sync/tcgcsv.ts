// Cliente y transformaciones para TCGCSV (https://tcgcsv.com), espejo diario de los precios de TCGplayer.
// Funciones puras separadas del acceso a red/BD para poder probarlas.

const BASE = process.env.TCGCSV_BASE ?? "https://tcgcsv.com/tcgplayer";
const USER_AGENT = "tcghits-weekly-sync/0.1";
// Los atributos de TCGplayer (HP, tipo, texto...) no se muestran en la app: solo se leen número y rareza.
// Guardarlos ocupaba ~66 MB de la base gratis de 1 GB (ver docs/cloudflare.md).

export interface TcgcsvCategory { categoryId: number; name: string; displayName: string; modifiedOn: string }
export interface TcgcsvGroup { groupId: number; name: string; abbreviation: string | null; publishedOn: string | null; modifiedOn: string; categoryId: number }
export interface TcgcsvProduct {
  productId: number; name: string; cleanName: string | null; imageUrl: string | null;
  categoryId: number; groupId: number; url: string | null; modifiedOn: string;
  extendedData?: { name: string; displayName: string; value: string }[];
}
export interface TcgcsvPrice {
  productId: number; lowPrice: number | null; midPrice: number | null; highPrice: number | null;
  marketPrice: number | null; directLowPrice: number | null; subTypeName: string;
}

export interface ProductRow {
  id: number; game_id: number; set_id: number; name: string; clean_name: string | null;
  number: string | null; rarity: string | null; is_card: boolean; image_url: string | null;
  tcgplayer_url: string | null; extended: Record<string, string>;
}
export interface PriceRow {
  product_id: number; sub_type: string; low: number | null; mid: number | null;
  high: number | null; market: number | null; direct_low: number | null;
}

/** Quita ceros a la izquierda de cada parte: "007/012" → "7/12". */
const looseNumber = (n: string) => n.trim().toUpperCase().replace(/(^|\/)0+(?=\d)/g, "$1");

/**
 * Nombre tal como viene impreso en la carta. TCGplayer a veces le pega el número al final
 * ("Blanche - 090/071"); como el número ya se muestra aparte, se quita. Las japonesas ya vienen en inglés.
 */
export function cardName(name: string, number: string | null): string {
  const m = number ? /^(.+) - (\S+)$/.exec(name) : null;
  return m && looseNumber(m[2]) === looseNumber(number!) ? m[1] : name;
}

/** Convierte un producto de TCGCSV a fila de la tabla products. */
/**
 * Fecha de salida de un set. Los sets reales llegan a medianoche ("2025-11-14T00:00:00"); los grupos
 * sin fecha (promos, kits, misceláneos) traen la hora en que TCGplayer generó los datos, así que se
 * toman como sin fecha para que no aparezcan como sets nuevos.
 */
export function groupDate(publishedOn: string | null): string | null {
  if (!publishedOn || !/^\d{4}-\d{2}-\d{2}(T00:00:00(\.0+)?Z?)?$/.test(publishedOn)) return null;
  return publishedOn.slice(0, 10);
}

export function toProductRow(p: TcgcsvProduct): ProductRow {
  const attr = (name: string) => p.extendedData?.find((e) => e.name === name)?.value ?? null;
  const number = attr("Number");
  const rawRarity = attr("Rarity");
  // Algunos juegos ponen "None" como rareza: se guarda vacía (pero sigue contando como carta).
  const rarity = rawRarity && !/^(none|n\/a|-)$/i.test(rawRarity.trim()) ? rawRarity : null;
  return {
    id: p.productId,
    game_id: p.categoryId,
    set_id: p.groupId,
    name: cardName(p.name, number),
    clean_name: p.cleanName,
    number,
    rarity,
    // Las cartas sueltas traen número o rareza; el sellado (sobres, cajas) no.
    is_card: number !== null || rawRarity !== null,
    image_url: p.imageUrl,
    // El link de TCGplayer sale del id (tcgplayer.com/product/<id>): no se guarda (~38 MB).
    tcgplayer_url: null,
    extended: {},
  };
}

export function toPriceRow(p: TcgcsvPrice): PriceRow {
  return {
    product_id: p.productId,
    sub_type: p.subTypeName || "Normal",
    low: p.lowPrice,
    mid: p.midPrice,
    high: p.highPrice,
    market: p.marketPrice,
    direct_low: p.directLowPrice,
  };
}

/** Lunes (UTC) de la semana de la fecha dada, como YYYY-MM-DD. Es la llave del historial semanal. */
export function weekStart(d: Date): string {
  const day = d.getUTCDay(); // 0 = domingo
  const diff = (day + 6) % 7;
  const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - diff));
  return monday.toISOString().slice(0, 10);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function getJson<T>(path: string): Promise<T[]> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(`${BASE}${path}`, { headers: { "user-agent": USER_AGENT, accept: "application/json" } });
      if (res.status === 404) return [];
      if (!res.ok) throw new Error(`HTTP ${res.status} en ${path}`);
      const body = (await res.json()) as { success: boolean; errors: string[]; results: T[] };
      if (!body.success) throw new Error(`TCGCSV error en ${path}: ${body.errors?.join(", ")}`);
      return body.results;
    } catch (e) {
      lastErr = e;
      await sleep(1000 * 2 ** attempt);
    }
  }
  throw lastErr;
}

export const tcgcsv = {
  categories: () => getJson<TcgcsvCategory>("/categories"),
  groups: (categoryId: number) => getJson<TcgcsvGroup>(`/${categoryId}/groups`),
  products: (categoryId: number, groupId: number) => getJson<TcgcsvProduct>(`/${categoryId}/${groupId}/products`),
  prices: (categoryId: number, groupId: number) => getJson<TcgcsvPrice>(`/${categoryId}/${groupId}/prices`),
};
