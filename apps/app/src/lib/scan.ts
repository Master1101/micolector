// Del texto que el OCR saca de una foto (líneas con su posición) a "cartas": cada título reconocido es una
// carta, y el código impreso más cercano lo acompaña. Así una foto de lote da varias cartas y lo que no es
// carta (un post-it, la mesa) se descarta solo porque no se parece a ningún nombre del catálogo.
// Sin React Native: se prueba en Node desde apps/api/test.
import { nameScore } from "./scan-match";

export type ScanLine = { text: string; score: number; x: number; y: number; w: number; h: number };

/** Números de carta comunes: "4/102", "025/198", "SV049", "OP01-001", "PRB02-006", "MP25-EN001", "BT1-001", "FB03-036", "E-08". */
const NUMBER_PATTERNS = [
  /\b(\d{1,3}[a-z]?)\s*\/\s*(\d{2,3})\b/i,
  /\b([A-Z]{1,4}\d{0,3}-[A-Z]{0,2}\d{2,4})(?![0-9])/,
  /\b(SV|SWSH|SM|XY|BW|TG|GG)\s?(\d{1,3})\b/,
];

/** El OCR confunde B↔8 y O↔0 en la parte de letras del código ("F803-132" es "FB03-132"). */
function fixCodeLetters(s: string) {
  return s.replace(/\b([A-Z0-9]{1,5})(?=-[A-Z]{0,2}\d)/g, (pre) => {
    // Las primeras 2 posiciones casi siempre son letras: 8→B, 0→O, 5→S.
    const head = pre.slice(0, 2).replace(/8/g, "B").replace(/0/g, "O").replace(/5/g, "S");
    return head + pre.slice(2);
  });
}

export function findNumber(text: string): string | null {
  const clean = fixCodeLetters(text.replace(/[|\\]/g, "/").replace(/[Oo](?=\d)/g, "0").toUpperCase().replace(/\s*-\s*/g, "-"));
  for (const re of NUMBER_PATTERNS) {
    const m = clean.match(re);
    if (!m) continue;
    if (re === NUMBER_PATTERNS[0]) return `${m[1]}/${m[2]}`;
    if (re === NUMBER_PATTERNS[2]) return `${m[1]}${m[2]}`;
    // Un código con letras al inicio y al menos 2 dígitos, para no confundir "FB03" sin guion.
    if (!/[A-Z]/.test(m[1].split("-")[0])) continue;
    return m[1];
  }
  return null;
}

/** Palabras de reglas y de tipo que nunca son el nombre de una carta. */
const RULE_WORDS = /\b(HP|PV|Weakness|Resistance|Retreat|Ability|Attack|Attacking|Damage|Illus|Pokémon|Trainer|Energy|Stage|Basic|Evolves|ATK|DEF|LP|Counter|Power|Cost|Life|Battle|Leader|Extra|On Play|Draw|Permanent|Activate|Main|Once|Turn|Auto|When|Blocker|Critical|Bandai|Made in Japan)\b/i;

/** "RedRibbonRobot" → "Red Ribbon Robot" (el OCR a veces se come los espacios). */
export function splitCamel(s: string) {
  return s.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/([:/,&])(?=\S)/g, "$1 ").replace(/\s+/g, " ").trim();
}

/** ¿Esta línea podría ser un nombre? Mayormente letras, de 3 a 48 caracteres, sin ser solo reglas. */
export function looksLikeName(raw: string) {
  const line = raw.replace(/[^\p{L}\p{N}' .\-:&!/,]/gu, " ").replace(/\s+/g, " ").trim();
  const letters = (line.match(/\p{L}/gu) ?? []).length;
  if (line.length < 3 || line.length > 48 || letters < 3 || letters / line.length < 0.6) return false;
  const rest = line.replace(new RegExp(RULE_WORDS.source, "gi"), "").replace(/[^\p{L}]/gu, "");
  return !(RULE_WORDS.test(line) && rest.length < 4);
}

/** Líneas que vale la pena buscar en el catálogo (texto limpio, en el orden de la foto). */
export function nameLines(lines: ScanLine[]): { i: number; text: string }[] {
  const out: { i: number; text: string }[] = [];
  lines.forEach((l, i) => {
    // "<King Piccolo>" o "《Planet Namek》" son menciones dentro del texto de reglas, no el título.
    if (l.score < 0.6 || /[<>《》〈〉]/.test(l.text) || !looksLikeName(l.text)) return;
    out.push({ i, text: splitCamel(l.text.normalize("NFKC").replace(/\s+(\d+\s*(HP|PV|LP)|\d{3,})\s*$/i, "")) });
  });
  // Máximo 60 (las más grandes: los títulos van con letra más grande que las reglas), en orden de la foto.
  if (out.length <= 60) return out;
  return [...out].sort((a, b) => lines[b.i].h - lines[a.i].h).slice(0, 60).sort((a, b) => a.i - b.i);
}

/** Códigos impresos encontrados, con la línea de donde salieron. */
export function codeLines(lines: ScanLine[]): { i: number; code: string }[] {
  const out: { i: number; code: string }[] = [];
  lines.forEach((l, i) => {
    const code = findNumber(l.text);
    if (code) out.push({ i, code });
  });
  return out;
}

export type Match = { id: number; name: string; number: string | null; score: number; image_url?: string | null } & Record<string, unknown>;

/** Una carta encontrada en la foto: su título, código, caja aproximada y candidatos ordenados. */
export type ScannedCard = { title: ScanLine; code: string | null; box: { x: number; y: number; w: number; h: number }; candidates: Match[] };

const CARD_RATIO = 63 / 88;


function median(v: number[]) {
  const s = [...v].sort((a, b) => a - b);
  return s.length ? s[s.length >> 1] : 0;
}

/** Caja aproximada de la carta a partir de su título (el título mide ~1/15 del alto de la carta). */
function cardBox(l: ScanLine) {
  const h = Math.max(l.h * 15, (l.w * 2) / CARD_RATIO);
  const w = h * CARD_RATIO;
  return { x: l.x + l.w / 2 - w / 2, y: l.y + l.h / 2 - h * 0.86, w, h };
}

/**
 * Arma las cartas. Cada línea con un nombre parecido es candidata a título; se suma el código impreso
 * más cercano (si nombre y código coinciden en la misma carta, es casi seguro). De dos títulos encimados
 * (el título y la línea de tipo de abajo) gana el de mejor puntaje. Los códigos que no quedaron con
 * ningún título forman su propia carta (título ilegible, pero el código sí se leyó).
 * `matches` = candidatos por índice de línea; `codeMatches` = cartas por código.
 */
export function groupCards(lines: ScanLine[], matches: Map<number, Match[]>, codeMatches: Map<string, Match[]>, minScore = 0.72): ScannedCard[] {
  const codes = codeLines(lines).filter((c) => (codeMatches.get(c.code) ?? []).length > 0);
  const medH = median(lines.map((l) => l.h));
  const nearestCode = (l: ScanLine) => {
    const cx = l.x + l.w / 2, cy = l.y + l.h / 2;
    let best: { i: number; code: string } | null = null, bestD = 5 * l.h + l.w * 0.8;
    for (const c of codes) {
      const o = lines[c.i];
      const d = Math.hypot(o.x + o.w / 2 - cx, o.y + o.h / 2 - cy);
      if (d < bestD) { bestD = d; best = c; }
    }
    return best;
  };

  type T = { i: number; score: number; code: { i: number; code: string } | null; candidates: Match[] };
  const titles: T[] = [];
  for (const [i, ms] of matches) {
    if (!ms?.length) continue;
    const l = lines[i];
    const code = nearestCode(l);
    const byCode = code ? codeMatches.get(code.code) ?? [] : [];
    // Para ser título, la línea tiene que parecerse por sí sola a un nombre (el código solo ayuda a ordenar).
    let own = Math.max(ms[0].score, ...byCode.map((m) => nameScore(l.text, m.name)));
    const letters = l.text.replace(/[^\p{L}]/gu, "");
    // Logos y avisos en mayúsculas ("DRAGON BALL", "STORE TOURNAMENT") casi nunca son el nombre.
    if (letters.length >= 4 && letters === letters.toUpperCase()) own -= 0.08;
    // Letra chica (texto de reglas) solo cuenta si se parece muchísimo.
    if (l.h < medH * 0.95 && own < 0.95) own -= 0.15;
    if (own < minScore) continue;
    const candidates = mergeCandidates(ms, byCode, l.text);
    titles.push({ i, score: candidates[0].score, code, candidates });
  }
  titles.sort((a, b) => b.score - a.score || lines[b.i].h - lines[a.i].h);
  const kept: T[] = [];
  for (const t of titles) {
    const l = lines[t.i];
    const clash = kept.some((k) => {
      const o = lines[k.i];
      const near = Math.abs(o.y + o.h / 2 - (l.y + l.h / 2)) < 2.6 * Math.max(o.h, l.h);
      const overlapX = Math.min(o.x + o.w, l.x + l.w) - Math.max(o.x, l.x) > -0.5 * Math.max(o.h, l.h);
      return near && overlapX;
    });
    if (!clash) kept.push(t);
  }

  // Un título mucho más chico dentro de la carta de otro título es una etiqueta de habilidad
  // ("Double Strike") o una mención, no otra carta.
  const byH = [...kept].sort((a, b) => lines[b.i].h - lines[a.i].h);
  const inside: Set<number> = new Set();
  for (const a of byH) {
    if (inside.has(a.i)) continue;
    const box = cardBox(lines[a.i]);
    for (const b of byH) {
      const l = lines[b.i];
      if (b === a || inside.has(b.i) || l.h >= lines[a.i].h * 0.75) continue;
      const cx = l.x + l.w / 2, cy = l.y + l.h / 2;
      if (cx > box.x && cx < box.x + box.w && cy > box.y && cy < box.y + box.h) inside.add(b.i);
    }
  }
  const cards: ScannedCard[] = kept.filter((t) => !inside.has(t.i)).map((t) => ({ title: lines[t.i], code: t.code?.code ?? null, box: cardBox(lines[t.i]), candidates: t.candidates }));
  // Códigos sueltos: si su carta no salió por nombre, la agregamos solo con el código.
  const usedCodes = new Set(kept.filter((t) => !inside.has(t.i)).map((t) => t.code?.i));
  for (const c of codes) {
    if (usedCodes.has(c.i)) continue;
    const ms = codeMatches.get(c.code) ?? [];
    const l = lines[c.i];
    // ¿Ya hay una carta cerca con este mismo número? Entonces el código era de esa.
    const dup = cards.some((k) => k.candidates[0]?.number?.toUpperCase() === c.code && Math.hypot(k.title.x - l.x, k.title.y - l.y) < 12 * l.h);
    if (dup) continue;
    const h = l.h * 30, w = h * CARD_RATIO;
    cards.push({ title: l, code: c.code, box: { x: l.x + l.w - w * 0.92, y: l.y - h * 0.86, w, h }, candidates: mergeCandidates([], ms) });
  }
  // En el orden de lectura: renglón por renglón, de izquierda a derecha.
  const rowH = cards.length ? Math.min(...cards.map((c) => c.box.h)) / 2 : 1;
  return cards.sort((a, b) => Math.round(a.title.y / rowH) - Math.round(b.title.y / rowH) || a.title.x - b.title.x);
}

/**
 * Junta los candidatos por nombre y por código. Si coinciden en ambos suben mucho (+0.5); los que solo
 * salen por código valen 0.5 más lo que se parezca su nombre a lo leído.
 */
export function mergeCandidates(byName: Match[], byCode: Match[], read = ""): Match[] {
  const all = new Map<number, Match>();
  for (const m of byName) all.set(m.id, { ...m });
  for (const m of byCode) {
    const prev = all.get(m.id);
    if (prev) prev.score = Math.min(1.5, prev.score + 0.5);
    else {
      const ns = read ? nameScore(read, m.name) : 0;
      all.set(m.id, { ...m, score: 0.5 + (ns >= 0.6 ? ns : 0.1) });
    }
  }
  // Sort estable: en empates se respeta el orden que mandó el servidor.
  return [...all.values()].sort((a, b) => b.score - a.score);
}

/** Búsqueda de texto de respaldo (cuando el usuario quiere escribir): nombre + número. */
export function suggestQuery(text: string) {
  const lines = text.split(/\n+/).map((t, i) => ({ text: t, score: 1, x: 0, y: i, w: 1, h: 1 }));
  const names = nameLines(lines).map((n) => n.text).slice(0, 5);
  const number = findNumber(text);
  return { query: [names[0], number].filter(Boolean).join(" "), names, number };
}

export function nameCandidates(text: string) {
  return suggestQuery(text).names;
}
