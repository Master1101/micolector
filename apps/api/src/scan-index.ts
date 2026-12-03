// Índice en memoria de los nombres de carta para el escaneo. El OCR confunde letras ("Doburo" por
// "Dabura", "Gohon" por "Gohan"), y el índice de trigramas de Postgres no las encuentra. Aquí cada
// nombre base se "dobla" (a/o/e → o, i/l/1 → i…) y se indexa por trigramas de esa forma doblada, así
// lo mal leído cae en el mismo lugar; luego nameScore ordena con la distancia de edición fina.
// Se arma una vez por instancia (unos 400 mil productos, ~1 s) y se renueva cada 6 horas.
import { pool } from "./db.js";
import { baseName, nameKey, nameScore } from "../../app/src/lib/scan-match.js";

const FOLD: Record<string, string> = { a: "o", e: "o", o: "o", "0": "o", i: "i", l: "i", "1": "i", j: "i", u: "u", v: "u", c: "c", g: "c", n: "n", h: "n", "8": "b", b: "b", "5": "s", s: "s" };
export function fold(key: string) {
  let out = "";
  for (const ch of key) out += FOLD[ch] ?? ch;
  return out;
}

function trigrams(s: string) {
  const p = `  ${s} `;
  const out = new Set<string>();
  for (let i = 0; i + 3 <= p.length; i++) out.add(p.slice(i, i + 3));
  return out;
}

type Entry = { base: string; ids: number[]; games: Set<number>; tri: number };
export type ScanIndex = { entries: Entry[]; postings: Map<string, number[]>; builtAt: number };

/** Arma el índice a partir de filas (id, game_id, name). Puro, para probarlo sin base. */
export function buildIndex(rows: { id: number; game_id: number; name: string }[]): ScanIndex {
  const byKey = new Map<string, Entry>();
  for (const r of rows) {
    const base = baseName(r.name);
    const key = nameKey(base);
    if (key.length < 2) continue;
    let e = byKey.get(key);
    if (!e) byKey.set(key, (e = { base, ids: [], games: new Set(), tri: key.length + 2 }));
    e.ids.push(r.id);
    e.games.add(r.game_id);
  }
  const entries = [...byKey.values()];
  const postings = new Map<string, number[]>();
  entries.forEach((e, n) => {
    for (const t of trigrams(fold(nameKey(e.base)))) {
      let p = postings.get(t);
      if (!p) postings.set(t, (p = []));
      p.push(n);
    }
  });
  return { entries, postings, builtAt: Date.now() };
}

/** Los nombres base más parecidos a lo leído: primero por trigramas doblados, luego con nameScore. */
export function searchIndex(idx: ScanIndex, read: string, opts: { game?: number; limit?: number; min?: number } = {}) {
  const key = nameKey(read);
  if (key.length < 3) return [];
  const q = trigrams(fold(key));
  const hits = new Map<number, number>();
  for (const t of q) {
    const p = idx.postings.get(t);
    // Trigramas demasiado comunes (" so", "on ") no ayudan a separar y cuestan mucho.
    if (!p || p.length > 20000) continue;
    for (const n of p) hits.set(n, (hits.get(n) ?? 0) + 1);
  }
  const need = Math.max(2, Math.ceil(q.size * 0.3));
  const pre: [number, number][] = [];
  // Parecido de trigramas (Jaccard aproximado): castiga nombres mucho más largos o más cortos que lo leído.
  for (const [n, c] of hits) if (c >= need) pre.push([n, c / (q.size + idx.entries[n].tri - c)]);
  pre.sort((a, b) => b[1] - a[1]);
  const out: { entry: Entry; score: number }[] = [];
  for (const [n] of pre.slice(0, 600)) {
    const e = idx.entries[n];
    if (opts.game && !e.games.has(opts.game)) continue;
    const score = nameScore(read, e.base);
    if (score >= (opts.min ?? 0.6)) out.push({ entry: e, score });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, opts.limit ?? 6);
}

let cached: Promise<ScanIndex> | null = null;
const TTL = 6 * 3600_000;

export function getIndex(): Promise<ScanIndex> {
  if (cached) {
    void cached.then((i) => { if (Date.now() - i.builtAt > TTL) cached = null; }).catch(() => (cached = null));
  }
  cached ??= pool
    .query<{ id: number; game_id: number; name: string }>("select id, game_id, name from products where is_card")
    .then((r) => buildIndex(r.rows))
    .catch((e) => { cached = null; throw e; });
  return cached;
}
