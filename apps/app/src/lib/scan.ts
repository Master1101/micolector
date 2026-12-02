// Lee el texto que el OCR saca de la foto de una carta y arma una búsqueda: nombre + número de colección.

/** Números de carta comunes: "4/102", "025/198", "SV049", "OP01-001", "PRB02-006", "MP25-EN001", "BT1-001". */
const NUMBER_PATTERNS = [
  /\b(\d{1,3}[a-z]?)\s*\/\s*(\d{2,3})\b/i,
  /\b([A-Z]{1,4}\d{1,3}-[A-Z]{0,2}\d{2,4})\b/,
  /\b(SV|SWSH|SM|XY|BW|TG|GG)\s?(\d{1,3})\b/,
];

export function findNumber(text: string): string | null {
  const clean = text.replace(/[|\\]/g, "/").replace(/[Oo](?=\d)/g, "0");
  for (const re of NUMBER_PATTERNS) {
    const m = clean.match(re);
    if (!m) continue;
    if (re === NUMBER_PATTERNS[0]) return `${m[1]}/${m[2]}`;
    if (re === NUMBER_PATTERNS[2]) return `${m[1]}${m[2]}`;
    return m[1];
  }
  return null;
}

/** Líneas que parecen un nombre: mayormente letras, de 3 a 32 caracteres, sin palabras de reglas. */
const RULE_WORDS = /\b(HP|PV|Weakness|Resistance|Retreat|Ability|Attack|Damage|Illus|Pokémon|Trainer|Energy|Stage|Basic|Evolves|ATK|DEF|LP|Counter|Power|Cost|Life)\b/i;

export function nameCandidates(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(/\n+/)) {
    // Sin puntos de vida al final ("Charizard 120 HP") ni símbolos sueltos.
    const line = raw.replace(/[^\p{L}\p{N}' .\-:&!]/gu, " ").replace(/\s+\d+\s*(HP|PV|LP)?\s*$/i, "").replace(/\s+/g, " ").trim();
    const letters = (line.match(/\p{L}/gu) ?? []).length;
    if (line.length < 3 || line.length > 32 || letters < 3 || letters / line.length < 0.7) continue;
    // Fuera las líneas que son solo texto de reglas ("Basic Pokémon", "Weakness Resistance Retreat Cost").
    const rest = line.replace(new RegExp(RULE_WORDS.source, "gi"), "").replace(/[^\p{L}]/gu, "");
    if (RULE_WORDS.test(line) && rest.length < 4) continue;
    const name = line;
    if (!out.some((o) => o.toLowerCase() === name.toLowerCase())) out.push(name);
    if (out.length >= 5) break;
  }
  return out;
}

/** Búsqueda sugerida: el primer nombre (arriba de la carta) más el número si lo encontró. */
export function suggestQuery(text: string) {
  const names = nameCandidates(text);
  const number = findNumber(text);
  return { query: [names[0], number].filter(Boolean).join(" "), names, number };
}
