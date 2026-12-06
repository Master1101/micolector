// Del texto que el OCR saca de una foto (líneas con su posición) a "cartas": cada título reconocido es una
// carta, y el código impreso más cercano lo acompaña. Así una foto de lote da varias cartas y lo que no es
// carta (un post-it, la mesa) se descarta solo porque no se parece a ningún nombre del catálogo.
// Sin React Native: se prueba en Node desde apps/api/test.
import { nameScore } from "./scan-match";
import { isKana, pokemonFromJapanese } from "./scan-ja";

export type ScanLine = { text: string; score: number; x: number; y: number; w: number; h: number };

/** Números de carta comunes: "4/102", "025/198", "SV049", "OP01-001", "PRB02-006", "MP25-EN001", "BT1-001", "FB03-036", "E-08". */
const NUMBER_PATTERNS = [
  // "098/096" aunque el OCR le pegue basura antes o después ("120098/09658" = "s2 D 098/096 SR").
  /(\d{3})\s*\/\s*(\d{3})/,
  /\b(\d{1,3}[a-z]?)\s*\/\s*(\d{2,3})\b/i,
  /\b([A-Z]{1,4}\d{0,3}-[A-Z]{0,2}\d{2,4})(?![0-9])/,
  // Sin guion, como sale al leer de cerca: "OP110411" = "OP11-041" + rareza.
  /\b(OP|ST|EB|PRB|FB|FS|BT|SB|EX)(\d{2})(\d{3})/,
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
    if (re === NUMBER_PATTERNS[0] || re === NUMBER_PATTERNS[1]) return `${m[1]}/${m[2]}`;
    if (re === NUMBER_PATTERNS[3]) return `${m[1]}${m[2]}-${m[3]}`;
    if (re === NUMBER_PATTERNS[4]) return `${m[1]}${m[2]}`;
    // Un código con letras al inicio y al menos 2 dígitos, para no confundir "FB03" sin guion.
    if (!/[A-Z]/.test(m[1].split("-")[0])) continue;
    return m[1];
  }
  return null;
}

/**
 * Palabras de reglas y de tipo que nunca son el nombre de una carta (inglés y español). Incluye los
 * atributos de One Piece ("STRIKE", "SLASH", "SPECIAL"…), que salían como la carta "Striker".
 */
const RULE_WORDS = /\b(HP|PV|PS|PI|Strike|Slash|Special|Wisdom|Ranged|Character|Event|Trigger|Don|B[aá]sico|Debilidad|Resistencia|Retirada|Body|Power|Weakness|Resistance|Retreat|Ability|Attack|Attacking|Damage|Illus|Pok[eé]mon|Trainer|Energy|Stage|Basic|Evolves|ATK|DEF|LP|Counter|Cost|Life|Battle|Leader|Extra|On Play|Draw|Permanent|Activate|Main|Once|Turn|Auto|When|Blocker|Critical|Bandai|Made in Japan)\b/i;

/** "RedRibbonRobot" → "Red Ribbon Robot" (el OCR a veces se come los espacios). */
export function splitCamel(s: string) {
  return s.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/([:/,&])(?=\S)/g, "$1 ").replace(/\s+/g, " ").trim();
}

/** ¿Esta línea podría ser un nombre? Mayormente letras, de 3 a 48 caracteres, sin ser solo reglas. */
export function looksLikeName(raw: string) {
  const line = raw.replace(/[^\p{L}\p{N}' .\-:&!/,]/gu, " ").replace(/\s+/g, " ").trim();
  const letters = (line.match(/\p{L}/gu) ?? []).length;
  if (line.length < 3 || line.length > 48 || letters < 3 || letters / line.length < 0.6) return false;
  // Sin apóstrofos para esta prueba: el OCR lee "S'TRIKE" con un apóstrofo de más.
  const bare = line.replace(/'/g, "");
  const rest = bare.replace(new RegExp(RULE_WORDS.source, "gi"), "").replace(/[^\p{L}]/gu, "");
  return !(RULE_WORDS.test(bare) && rest.length < 4);
}

/**
 * Títulos japoneses de Pokémon pasados al inglés ("キュウコンV" → "Ninetales V"), que es como están en la
 * base. Se hace antes de todo lo demás para que el resto compare nombres en inglés. El texto de reglas en
 * japonés no se parece a ningún Pokémon y se queda igual.
 */
export function translateJapanese(lines: ScanLine[]): ScanLine[] {
  return lines.map((l) => {
    if (!isKana(l.text)) return l;
    const en = pokemonFromJapanese(l.text);
    return en ? { ...l, text: en } : l;
  });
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
export type CodeLine = { i: number; code: string; alts: string[]; weak: boolean };

/**
 * Otras lecturas posibles de un código que no existe tal cual: el OCR pega la marca de rareza o de
 * versión ("SP ST24-004 SR" → "PST24-0045"). Se prueban en orden si el código leído no trae cartas.
 */
export function codeAlts(code: string): string[] {
  const m = code.match(/^([A-Z]+)(\d*)-([A-Z]{0,2})(\d+)$/);
  if (!m) return [];
  const [, letters, n, mid, digits] = m;
  const heads = letters.length >= 3 ? [letters, letters.slice(1)] : [letters];
  const tails = digits.length === 4 ? [digits, digits.slice(0, 3)] : [digits];
  const out: string[] = [];
  for (const h of heads) for (const t of tails) {
    const c = `${h}${n}-${mid}${t}`;
    if (c !== code) out.push(c);
  }
  return out;
}

/**
 * Número suelto de 2-3 cifras ("052", "174"): así vienen las promos de Pokémon (SVP 052). Solo sirve
 * para confirmar una carta cuyo nombre ya se leyó, nunca forma una carta por sí solo (también son PS o daño).
 */
function weakNumber(text: string) {
  const t = text.normalize("NFKC").trim();
  // "0017038": la diagonal de "001/038" leída como 7 o 1. Solo como número débil (debe coincidir el nombre).
  const slash = t.match(/^[^\p{N}]{0,3}?(\d{3})[71](\d{3})[^\p{N}]{0,2}$/u);
  if (slash) return `${slash[1]}/${slash[2]}`;
  const m = t.match(/^[^\p{N}]{0,3}?(\d{2,3})[^\p{N}]{0,2}$/u);
  return m ? m[1] : null;
}

export function codeLines(lines: ScanLine[]): CodeLine[] {
  const out: CodeLine[] = [];
  lines.forEach((l, i) => {
    const code = findNumber(l.text);
    if (code) out.push({ i, code, alts: codeAlts(code), weak: false });
    else {
      const w = weakNumber(l.text);
      if (w) out.push({ i, code: w, alts: [], weak: true });
    }
  });
  return out;
}

/** Lo que se manda a /scan/match: códigos (con sus otras lecturas) y, aparte, los números sueltos. */
export function codeQuery(codes: CodeLine[]) {
  const strong = [...new Set(codes.filter((c) => !c.weak).flatMap((c) => [c.code, ...c.alts]))].slice(0, 40);
  const weak = [...new Set(codes.filter((c) => c.weak).map((c) => c.code))].slice(0, 30);
  return { codes: strong, weak };
}

export type Match = { id: number; name: string; number: string | null; score: number; image_url?: string | null } & Record<string, unknown>;

/** Una carta encontrada en la foto: su título, código, caja aproximada y candidatos ordenados. */
export type ScannedCard = {
  title: ScanLine; code: string | null; box: { x: number; y: number; w: number; h: number }; candidates: Match[];
  /** Si está en mica de PSA: "PSA 10" (se lee de la etiqueta). */
  grade?: string;
};

const CARD_RATIO = 63 / 88;

function median(v: number[]) {
  const s = [...v].sort((a, b) => a - b);
  return s.length ? s[s.length >> 1] : 0;
}

/** Juegos con el nombre ARRIBA de la carta y el número abajo (en One Piece y Dragon Ball va abajo). */
const TOP_TITLE_GAMES = new Set([1, 2, 3, 85]);
const topTitle = (ms: Match[]) => TOP_TITLE_GAMES.has(Number(ms[0]?.game_id));

/** Caja aproximada de la carta a partir de su título (el título mide ~1/15 del alto en One Piece y DBS, ~1/18 en Pokémon). */
function cardBox(l: ScanLine, top = false) {
  const h = Math.max(l.h * (top ? 18 : 15), (l.w * 2) / CARD_RATIO);
  const w = h * CARD_RATIO;
  return { x: l.x + l.w / 2 - w / 2, y: l.y + l.h / 2 - h * (top ? 0.07 : 0.86), w, h };
}

const center = (l: { x: number; y: number; w: number; h: number }) => ({ x: l.x + l.w / 2, y: l.y + l.h / 2 });
const inBox = (p: { x: number; y: number }, b: { x: number; y: number; w: number; h: number }) => p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h;

/** Versiones en japonés: el juego "(Japón)" o los sets oficiales de Bandai Japón (ids altos). */
const isJapanese = (m: Match) => /jap[oó]n|japan/i.test(String(m.game_name ?? "")) || Number(m.set_id) >= 1.4e9;

/**
 * ¿La carta está en japonés o en inglés/español? Se cuenta el texto dentro de su caja: el lector chino
 * convierte el kana en caracteres CJK, así que cualquier CJK cuenta como japonés.
 */
function scriptOf(lines: ScanLine[], box: ScannedCard["box"], skip: number) {
  let cjk = 0, latin = 0;
  lines.forEach((l, i) => {
    if (i === skip || !inBox(center(l), box)) return;
    cjk += (l.text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu) ?? []).length;
    latin += (l.text.match(/[A-Za-z]/g) ?? []).length;
  });
  return cjk >= 4 ? "jp" : cjk === 0 && latin >= 15 ? "latin" : null;
}

/** Calificación PSA según la palabra de la etiqueta (la cifra a veces no se lee). */
const PSA_WORDS: [RegExp, number][] = [[/^GEMMT/, 10], [/^NMMT/, 8], [/^EXMT/, 6], [/^VGEX/, 4], [/^MINT/, 9]];

type Label = { lines: Set<number>; box: { x: number; y: number; w: number; h: number }; code: CodeLine | null; grade: string | null; words: Set<string> };

/**
 * Etiquetas de cartas gradeadas (PSA): un número de certificado de 8-10 cifras junto a la calificación
 * ("GEM MT") o al código ("#FB02-139"). Las líneas de la etiqueta no son títulos de carta: su código y
 * su calificación se le pasan a la carta de abajo.
 */
function slabLabels(lines: ScanLine[], codes: CodeLine[]): Label[] {
  const out: Label[] = [];
  lines.forEach((c, ci) => {
    if (!/^\d{8,10}$/.test(c.text.replace(/\s/g, ""))) return;
    const band = { x: c.x + c.w - 24 * c.h, y: c.y - 4.5 * c.h, w: 27 * c.h, h: 6 * c.h };
    const idx = lines.map((_, i) => i).filter((i) => i === ci || inBox(center(lines[i]), band));
    const flat = idx.map((i) => lines[i].text.toUpperCase().replace(/[^A-Z0-9#]/g, ""));
    const gradeWord = flat.map((t) => PSA_WORDS.find(([re]) => re.test(t))).find(Boolean);
    const code = codes.find((k) => !k.weak && idx.includes(k.i)) ?? null;
    if (!gradeWord && !code) return;
    const num = flat.map((t) => t.match(/^(?:GEMMT|MINT|NMMT|NM|EXMT|EX|VGEX|VG)?(10|[1-9])$/)?.[1]).find(Boolean);
    const xs = idx.map((i) => lines[i]);
    const x0 = Math.min(...xs.map((l) => l.x)), y0 = Math.min(...xs.map((l) => l.y));
    const box = { x: x0, y: y0, w: Math.max(...xs.map((l) => l.x + l.w)) - x0, h: Math.max(...xs.map((l) => l.y + l.h)) - y0 };
    const words = new Set(idx.flatMap((i) => lines[i].text.toUpperCase().replace(/\bALT\b/g, "ALTERNATE").split(/[^A-Z]+/)).filter((w) => w.length > 1));
    out.push({ lines: new Set(idx), box, code, grade: gradeWord || num ? `PSA ${num ?? gradeWord![1]}` : null, words });
  });
  return out;
}

/** Palabras de la versión entre paréntesis: "Vegito - FB02-139 (Super Alternate Art)" → super, alternate, art. */
function variantWords(name: string) {
  return [...name.matchAll(/\(([^()]*)\)/g)].flatMap((m) => m[1].toUpperCase().split(/[^A-Z]+/)).filter((w) => w.length > 1);
}

/**
 * Arma las cartas. Cada línea con un nombre parecido es candidata a título; se suma el código impreso
 * más cercano (si nombre y código coinciden en la misma carta, es casi seguro). De dos títulos encimados
 * (el título y la línea de tipo de abajo) gana el de mejor puntaje. Los códigos que no quedaron con
 * ningún título forman su propia carta (título ilegible, pero el código sí se leyó).
 * `matches` = candidatos por índice de línea; `codeMatches` = cartas por código (también los números sueltos).
 */
export function groupCards(lines: ScanLine[], matches: Map<number, Match[]>, codeMatches: Map<string, Match[]>, minScore = 0.72): ScannedCard[] {
  // Cada código con la primera lectura que sí trae cartas ("PST24-0045" → "ST24-004").
  const codes = codeLines(lines).flatMap((c) => {
    const code = [c.code, ...c.alts].find((k) => (codeMatches.get(k) ?? []).length > 0);
    return code ? [{ ...c, code }] : [];
  });
  const labels = slabLabels(lines, codes);
  const inLabel = (i: number) => labels.some((lb) => lb.lines.has(i));
  const strong = codes.filter((c) => !c.weak && !inLabel(c.i));
  const medH = median(lines.map((l) => l.h));
  const nearestCode = (l: ScanLine) => {
    const cx = l.x + l.w / 2, cy = l.y + l.h / 2;
    let best: CodeLine | null = null, bestD = 5 * l.h + l.w * 0.8;
    for (const c of strong) {
      const o = lines[c.i];
      const d = Math.hypot(o.x + o.w / 2 - cx, o.y + o.h / 2 - cy);
      if (d < bestD) { bestD = d; best = c; }
    }
    return best;
  };

  type T = { i: number; score: number; code: CodeLine | null; candidates: Match[] };
  const titles: T[] = [];
  for (const [i, ms] of matches) {
    if (!ms?.length || inLabel(i)) continue;
    const l = lines[i];
    // El código más cercano solo si es de una carta con nombre parecido: en Pokémon el número de la carta
    // de arriba queda pegado al nombre de la de abajo.
    let code = nearestCode(l);
    if (code && !(codeMatches.get(code.code) ?? []).some((m) => nameScore(l.text, m.name) >= 0.6)) code = null;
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
  // ("Double Strike") o una mención, no otra carta. Y un parecido flojo (ataque "Tipo Cristal" ~ carta
  // "Fire Crystal") junto a un título claro de tamaño parecido es texto de esa misma carta.
  const byH = [...kept].sort((a, b) => lines[b.i].h - lines[a.i].h);
  const inside: Set<number> = new Set();
  for (const a of byH) {
    if (inside.has(a.i)) continue;
    const la = lines[a.i];
    const box = cardBox(la, topTitle(a.candidates));
    const ca = center(la), H = la.h * 21, W = H * CARD_RATIO;
    for (const b of byH) {
      const l = lines[b.i];
      if (b === a || inside.has(b.i)) continue;
      const cb = center(l);
      if (l.h < la.h * 0.75 && inBox(cb, box)) inside.add(b.i);
      else if (a.score >= 0.95 && b.score < 0.9 && l.h <= la.h * 1.15 && Math.abs(cb.y - ca.y) <= 0.75 * H && Math.abs(cb.x - ca.x) <= 0.5 * W) inside.add(b.i);
    }
  }
  const final = kept.filter((t) => !inside.has(t.i));
  const used = new Set(final.flatMap((t) => (t.code ? [t.code.i] : [])));
  const cards: ScannedCard[] = final.map((t) => ({ title: lines[t.i], code: t.code?.code ?? null, box: cardBox(lines[t.i], topTitle(t.candidates)), candidates: t.candidates }));

  // Títulos sin código: el número puede estar lejos del nombre (en Pokémon el nombre va arriba y el número
  // abajo; en las promos es un número suelto, "052"). Se acepta solo si ese número es de una carta con el
  // mismo nombre, así nunca se pega el código de la carta de al lado.
  for (const card of cards) {
    if (card.code) continue;
    const ct = center(card.title), H = card.title.h * 21, W = H * CARD_RATIO, top = topTitle(card.candidates);
    // Gana un código impreso sobre un número suelto; entre números sueltos, en Pokémon el de más abajo
    // (arriba están los PS: "Eevee 200" no es la promo 200), y si no, el más cercano.
    let best: { c: CodeLine; ms: Match[]; rank: number } | null = null;
    for (const c of codes) {
      if (used.has(c.i) || inLabel(c.i)) continue;
      const p = center(lines[c.i]), dy = p.y - ct.y, dx = Math.abs(p.x - ct.x);
      if (dx > 0.6 * W || (top ? dy <= 0 || dy > 1.05 * H : Math.abs(dy) > 0.35 * H)) continue;
      const ms = (codeMatches.get(c.code) ?? []).filter((m) => nameScore(card.title.text, m.name) >= 0.8);
      const rank = (c.weak ? 0 : 1e6) + (top ? dy : -Math.hypot(dx, dy));
      if (ms.length && (!best || rank > best.rank)) best = { c, ms, rank };
    }
    if (!best) continue;
    used.add(best.c.i);
    card.code = best.c.code;
    card.candidates = mergeCandidates(card.candidates, best.ms, card.title.text);
  }

  // Códigos sueltos: si su carta no salió por nombre, la agregamos solo con el código.
  for (const c of strong) {
    if (used.has(c.i)) continue;
    const ms = codeMatches.get(c.code) ?? [];
    const l = lines[c.i];
    // ¿Ya hay una carta cerca con este mismo número? Entonces el código era de esa.
    const dup = cards.some((k) => k.candidates[0]?.number?.toUpperCase() === c.code && Math.hypot(k.title.x - l.x, k.title.y - l.y) < 12 * l.h);
    if (dup) continue;
    const h = l.h * 30, w = h * CARD_RATIO;
    cards.push({ title: l, code: c.code, box: { x: l.x + l.w - w * 0.92, y: l.y - h * 0.86, w, h }, candidates: mergeCandidates([], ms) });
  }

  // Cartas gradeadas: el código y la calificación de la etiqueta van con la carta que está debajo (si su
  // nombre no se leyó, la etiqueta sola forma la carta). La versión de la etiqueta ("SUPER ALT ART") desempata.
  for (const lb of labels) {
    const byCode = lb.code ? codeMatches.get(lb.code.code) ?? [] : [];
    const nameIdx = [...lb.lines].filter((i) => (matches.get(i) ?? []).length > 0);
    const lc = center(lb.box);
    let card = cards
      .filter((k) => {
        const p = center(k.title);
        const agrees = byCode.some((m) => nameScore(k.title.text, m.name) >= 0.8) || nameIdx.some((i) => nameScore(k.title.text, matches.get(i)![0].name) >= 0.8);
        return agrees && p.y > lb.box.y + lb.box.h && p.y - (lb.box.y + lb.box.h) < 2.5 * lb.box.w && Math.abs(p.x - lc.x) < 0.6 * lb.box.w;
      })
      .sort((a, b) => a.title.y - b.title.y)[0];
    if (card) card.candidates = mergeCandidates(card.candidates, byCode, card.title.text);
    else if (byCode.length || nameIdx.length) {
      const title = lines[nameIdx[0] ?? lb.code!.i];
      card = { title, code: null, box: { x: lb.box.x, y: lb.box.y, w: lb.box.w, h: lb.box.w * 1.75 }, candidates: mergeCandidates(nameIdx.length ? matches.get(nameIdx[0])! : [], byCode, title.text) };
      cards.push(card);
    } else continue;
    card.code = lb.code?.code ?? card.code;
    if (lb.grade) card.grade = lb.grade;
    for (const m of card.candidates) {
      const w = variantWords(m.name);
      if (w.length && w.every((x) => lb.words.has(x))) m.score += 0.01 * w.length;
    }
    card.candidates.sort((a, b) => b.score - a.score);
  }

  // Idioma: si el texto de la carta es japonés, primero las versiones japonesas (y al revés). Solo desempata.
  for (const card of cards) {
    const script = scriptOf(lines, card.box, lines.indexOf(card.title));
    if (!script) continue;
    for (const m of card.candidates) if (isJapanese(m) === (script === "jp")) m.score += 0.03;
    card.candidates.sort((a, b) => b.score - a.score);
  }

  // En el orden de lectura: renglón por renglón, de izquierda a derecha.
  const rowH = cards.length ? Math.min(...cards.map((c) => c.box.h)) / 2 : 1;
  return cards.sort((a, b) => Math.round(a.title.y / rowH) - Math.round(b.title.y / rowH) || a.title.x - b.title.x);
}

/**
 * Dónde suele ir el código de una carta que salió sin él, para leer ese pedazo de cerca (en la foto
 * completa sale muy chico). One Piece y Dragon Ball: a la derecha del nombre, abajo. Pokémon: abajo a la izquierda.
 */
export function codeZone(card: ScannedCard): { x: number; y: number; w: number; h: number } {
  if (topTitle(card.candidates)) {
    const b = card.box;
    return { x: b.x, y: b.y + b.h * 0.84, w: b.w * 0.65, h: b.h * 0.17 };
  }
  const l = card.title, W = l.h * 15 * CARD_RATIO;
  return { x: l.x + l.w / 2, y: l.y - 0.3 * l.h, w: 0.55 * W, h: 3 * l.h };
}

/** Los códigos (y sus otras lecturas) que salieron al leer de cerca la zona de una carta. */
export function zoneCodes(texts: string[]): string[] {
  return [...new Set(texts.flatMap((t) => {
    const c = findNumber(t);
    return c ? [c, ...codeAlts(c)] : [];
  }))];
}

/**
 * Le pone a la carta el código leído de cerca, solo si es de una carta con el mismo nombre (así un número
 * de daño o de otra carta no cambia nada). Devuelve true si cambió.
 */
export function attachZoneCode(card: ScannedCard, codes: string[], codeMatches: Map<string, Match[]>): boolean {
  for (const c of codes) {
    const ms = (codeMatches.get(c) ?? []).filter((m) => nameScore(card.title.text, m.name) >= 0.8);
    if (!ms.length) continue;
    card.code = c;
    card.candidates = mergeCandidates(card.candidates, ms, card.title.text);
    return true;
  }
  return false;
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
