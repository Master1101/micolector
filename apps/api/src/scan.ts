// Escaneo: recibe las líneas que el OCR leyó en el dispositivo y devuelve, por línea, las cartas cuyo
// nombre más se parece (y, por código impreso, las que tienen ese número). El dispositivo decide qué
// líneas son títulos y arma las cartas; aquí solo se busca en nuestra base, nunca en APIs de fuera.
import { pool } from "./db.js";
import { nameScore } from "../../app/src/lib/scan-match.js";

export { baseName, nameKey, nameScore } from "../../app/src/lib/scan-match.js";

export type ScanMatch = {
  id: number; name: string; number: string | null; rarity: string | null; image_url: string | null;
  set_id: number; set_name: string; game_id: number; game_name: string; market: number | null; change_pct: number | null; score: number;
};

const COLS = `p.id, p.name, p.number, p.rarity, p.image_url, s.id as set_id, s.name as set_name,
  g.id as game_id, g.display_name as game_name, p.main_market as market, p.main_change_pct as change_pct`;

/**
 * Candidatos por línea leída. Usa el índice de trigramas de search_text para traer los parecidos y luego
 * los ordena con nameScore. `codes` se buscan exacto en products.number.
 */
export async function scanMatch(input: { lines: string[]; codes: string[]; game?: number }) {
  const lines = input.lines.map((l) => l.slice(0, 60)).slice(0, 60);
  const codes = [...new Set(input.codes.map((c) => c.toUpperCase().slice(0, 20)))].slice(0, 30);
  const game = input.game ? "and p.game_id = $2" : "";
  const client = await pool.connect();
  try {
    await client.query("begin");
    // Más permisivo que el buscador normal: el OCR deja letras mal leídas.
    await client.query("set local pg_trgm.word_similarity_threshold = 0.45");
    const byLine = lines.length
      ? await client.query(
          `select l.i::int as i, c.*
           from unnest($1::text[]) with ordinality as l(txt, i)
           cross join lateral (
             select ${COLS}
             from products p join sets s on s.id = p.set_id join games g on g.id = p.game_id
             where p.is_card and lower(f_unaccent(l.txt)) <% p.search_text ${game}
             order by word_similarity(lower(f_unaccent(l.txt)), p.search_text) desc, p.main_market desc nulls last
             limit 40
           ) c`,
          input.game ? [lines, input.game] : [lines],
        )
      : { rows: [] };
    const byCode = codes.length
      ? await client.query(
          `select upper(p.number) as code, ${COLS}
           from products p join sets s on s.id = p.set_id join games g on g.id = p.game_id
           where p.is_card and upper(p.number) = any($1::text[]) ${game}
           order by p.main_market desc nulls last limit 300`,
          input.game ? [codes, input.game] : [codes],
        )
      : { rows: [] };
    await client.query("commit");
    return rankMatches(lines, byLine.rows, codes, byCode.rows);
  } catch (e) {
    await client.query("rollback").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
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
  const lineMatches = out.map((ms) => ms.filter((m) => m.score >= 0.5).sort((a, b) => b.score - a.score || (b.market ?? 0) - (a.market ?? 0)).slice(0, 15));
  const codeMatches: Record<string, ScanMatch[]> = {};
  for (const c of codes) codeMatches[c] = [];
  for (const r of byCode) {
    const { code, ...m } = r;
    codeMatches[code]?.push({ ...m, market: num(m.market), change_pct: num(m.change_pct), score: 0 });
  }
  return { lines: lineMatches, codes: codeMatches };
}

const num = (v: unknown) => (v == null ? null : Number(v));
const round = (v: number) => Math.round(v * 1000) / 1000;
