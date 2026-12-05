// Escaneo: recibe las líneas que el OCR leyó en el dispositivo y devuelve, por línea, las cartas cuyo
// nombre más se parece (y, por código impreso, las que tienen ese número). El dispositivo decide qué
// líneas son títulos y arma las cartas; aquí solo se busca en nuestra base, nunca en APIs de fuera.
import { pool } from "./db.js";
import { baseName, nameKey, nameScore } from "../../app/src/lib/scan-match.js";
import { getIndex, searchIndex } from "./scan-index.js";

export { baseName, nameKey, nameScore } from "../../app/src/lib/scan-match.js";

export type ScanMatch = {
  id: number; name: string; number: string | null; rarity: string | null; image_url: string | null;
  set_id: number; set_name: string; game_id: number; game_name: string; market: number | null; change_pct: number | null; listed?: boolean; score: number;
};

const COLS = `p.id, p.name, p.number, p.rarity, p.image_url, s.id as set_id, s.name as set_name,
  g.id as game_id, g.display_name as game_name, p.main_market as market, p.main_change_pct as change_pct, p.main_listed as listed`;

/**
 * Candidatos por línea leída: busca en el índice en memoria de nombres (tolerante a letras mal leídas) y
 * trae de la base los productos de esos nombres. `codes` se buscan exacto en products.number. Las
 * cartas del juego que más aparece en la foto van primero (en un lote casi siempre es un solo juego).
 */
export async function scanMatch(input: { lines: string[]; codes: string[]; weak?: string[]; game?: number }) {
  const lines = input.lines.map((l) => l.slice(0, 60)).slice(0, 60);
  const codes = [...new Set(input.codes.map((c) => c.toUpperCase().slice(0, 20)))].slice(0, 40);
  const weak = [...new Set((input.weak ?? []).filter((c) => /^\d{2,3}$|^\d{3}\/\d{3}$/.test(c)))].slice(0, 30);
  const idx = await getIndex();
  // Números sueltos ("052" de una promo SVP): solo entre las cartas con un nombre parecido a lo leído
  // (con margen, para que "Eevee" encuentre "Eevee ex"), nunca en todo el catálogo.
  const weakIds = weak.length
    ? [...new Set(lines.flatMap((l) => searchIndex(idx, l, { game: input.game, limit: 8, min: 0.75 }).flatMap((h) => h.entry.ids)))].slice(0, 5000)
    : [];
  const perLine = lines.map((l) => {
    const hits = searchIndex(idx, l, { game: input.game, limit: 4 });
    const best = hits[0]?.score ?? 0;
    return hits.filter((h) => h.score >= best - 0.12).slice(0, 3);
  });
  // Hasta 60 productos por nombre (los más nuevos primero: ids más altos).
  const scoreOf = new Map<number, number>();
  const lineOf: Map<number, number>[] = perLine.map(() => new Map());
  perLine.forEach((hits, i) => {
    for (const h of hits) {
      const ids = h.entry.ids.slice(-60);
      for (const id of ids) { lineOf[i].set(id, h.score); scoreOf.set(id, Math.max(scoreOf.get(id) ?? 0, h.score)); }
    }
  });
  const ids = [...scoreOf.keys()];
  const game = input.game ? `and p.game_id = ${Number(input.game)}` : "";
  const [byId, byCode, byWeak] = await Promise.all([
    ids.length
      ? pool.query(`select ${COLS} from products p join sets s on s.id = p.set_id join games g on g.id = p.game_id where p.id = any($1::int[]) ${game}`, [ids])
      : { rows: [] },
    codes.length
      ? pool.query(
          `select upper(p.number) as code, ${COLS}
           from products p join sets s on s.id = p.set_id join games g on g.id = p.game_id
           where p.is_card and upper(p.number) = any($1::text[]) ${game}
           order by p.main_market desc nulls last limit 300`,
          [codes],
        )
      : { rows: [] },
    weakIds.length
      ? pool.query(
          `select upper(p.number) as code, ${COLS}
           from products p join sets s on s.id = p.set_id join games g on g.id = p.game_id
           where p.id = any($1::int[]) and upper(p.number) = any($2::text[]) limit 200`,
          [weakIds, weak],
        )
      : { rows: [] },
  ]);
  const rows = new Map<number, Omit<ScanMatch, "score">>(byId.rows.map((r) => [r.id, r]));
  const byLine: (Omit<ScanMatch, "score"> & { i: number })[] = [];
  lineOf.forEach((m, i) => { for (const id of m.keys()) { const r = rows.get(id); if (r) byLine.push({ ...r, i: i + 1 }); } });
  return rankMatches(lines, byLine, [...codes, ...weak], [...byCode.rows, ...byWeak.rows]);
}

/** El juego que más se repite entre los mejores candidatos (en un lote casi siempre es uno solo). */
function mainGame(lists: ScanMatch[][]) {
  const count = new Map<number, number>();
  for (const ms of lists) {
    const top = ms[0];
    if (top && top.score >= 0.85) count.set(top.game_id, (count.get(top.game_id) ?? 0) + 1);
  }
  let best: number | null = null, n = 0;
  for (const [g, c] of count) if (c > n) { best = g; n = c; }
  return best;
}

/** Ordena los candidatos de cada línea con nameScore (puro, para probarlo sin base de datos). */
export function rankMatches(
  lines: string[],
  byLine: (Omit<ScanMatch, "score"> & { i: number })[],
  codes: string[],
  byCode: (Omit<ScanMatch, "score"> & { code: string })[],
) {
  const out = lines.map(() => [] as ScanMatch[]);
  for (const r of byLine) {
    const i = r.i - 1;
    const { i: _i, ...m } = r;
    out[i]?.push({ ...m, market: num(m.market), change_pct: num(m.change_pct), score: round(nameScore(lines[i], m.name)) });
  }
  const codeMatches: Record<string, ScanMatch[]> = {};
  for (const c of codes) codeMatches[c] = [];
  for (const r of byCode) {
    const { code, ...m } = r;
    codeMatches[code]?.push({ ...m, market: num(m.market), change_pct: num(m.change_pct), score: 0 });
  }
  const sorted = out.map((ms) => ms.filter((m) => m.score >= 0.5).sort((a, b) => b.score - a.score));
  const g = mainGame([...sorted, ...Object.values(codeMatches).map((ms) => ms.map((m) => ({ ...m, score: 1 })))]);
  // Fuera del juego principal de la foto, un parecido tiene que ser muy claro (y nada de palabras cortas:
  // "Loto", "Eto" o "Thor" existen en otros juegos y salen de pedazos de texto de reglas).
  if (g != null) sorted.forEach((ms, i) => {
    const short = nameKey(lines[i]).length < 5;
    for (const m of ms) if (m.game_id !== g) m.score = round(m.score - (short ? 0.5 : 0.25));
  });
  const lineMatches = sorted.map((ms) =>
    // Empates de nombre: primero el juego de la foto y la versión normal (sin "(Alternate Art)" ni promo) y
    // la más barata: en un lote casi todo son cartas comunes. El desempate por imagen en el celular reordena.
    diverse(ms.sort((a, b) => b.score - a.score || Number(b.game_id === g) - Number(a.game_id === g) || Number(plain(b.name)) - Number(plain(a.name)) || (a.market ?? 1e9) - (b.market ?? 1e9)), 15),
  );
  return { lines: lineMatches, codes: codeMatches, game: g };
}

const plain = (name: string) => !name.includes("(");
/**
 * Los primeros `n`, pero sin que un nombre con muchas impresiones ("Venusaur") se lleve todos los lugares:
 * así "M Venusaur EX", que también se parece a "MVenusaur", sale en "¿No es esta?".
 */
function diverse(ms: ScanMatch[], n: number) {
  const per = new Map<string, number>(), out: ScanMatch[] = [], rest: ScanMatch[] = [];
  for (const m of ms) {
    const k = baseName(m.name).toLowerCase();
    const c = per.get(k) ?? 0;
    per.set(k, c + 1);
    (c < n - 4 ? out : rest).push(m);
  }
  return [...out.slice(0, n), ...rest].slice(0, n);
}
const num = (v: unknown) => (v == null ? null : Number(v));
const round = (v: number) => Math.round(v * 1000) / 1000;
