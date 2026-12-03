// Parecido entre lo que leyó el OCR y el nombre de una carta. Lo usan la API (para ordenar candidatos)
// y la app (para juntar nombre + código), por eso vive aquí sin dependencias.

/** "Son Goku - FB03-036 (Judge Pack 02)" → "Son Goku": sin código ni variante entre paréntesis. */
export function baseName(name: string) {
  // Paréntesis anidados ("(Judge Pack (Store Judge) 02)"): se quitan de adentro hacia afuera.
  let s = name, prev = "";
  while (s !== prev) { prev = s; s = s.replace(/\s*\([^()]*\)\s*/g, " "); }
  return s
    .replace(/\s+-\s+[A-Z0-9]{1,6}-?[A-Z]{0,3}\d{1,4}[a-z]?\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Clave para comparar: minúsculas, sin acentos ni signos ni espacios (el OCR a veces se los come). */
export function nameKey(s: string) {
  return s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

/** Letras que el OCR confunde seguido con la tipografía de las cartas: cambiarlas cuesta menos. */
const CONFUSED = new Set(["ao", "oa", "ce", "ec", "il", "li", "1l", "l1", "1i", "i1", "0o", "o0", "8b", "b8", "5s", "s5", "uv", "vu", "eo", "oe", "un", "nu", "cg", "gc", "rn", "nr", "hn", "nh", "tf", "ft", "ij", "ji"]);

/** Distancia de edición con costo menor para las confusiones típicas del OCR ("Doburo" ~ "Dabura"). */
function levenshtein(a: string, b: string) {
  if (a === b) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      const sub = a[i - 1] === b[j - 1] ? 0 : CONFUSED.has(a[i - 1] + b[j - 1]) ? 0.35 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + sub);
    }
    prev = cur;
  }
  return prev[b.length];
}

/**
 * Qué tanto se parece lo leído al nombre de la carta (0..1). Tolera letras mal leídas ("Bulmo" ~ "Bulma"),
 * un poco de basura pegada ("Piccolo Jr. B1") y nombres cortados. Una línea larga de reglas que solo
 * menciona el nombre ("add 1 <Goku Black> card") NO cuenta como el nombre.
 */
export function nameScore(read: string, name: string) {
  const a = nameKey(read), b = nameKey(baseName(name));
  if (a.length < 3 || b.length < 3) return 0;
  let s = 1 - levenshtein(a, b) / Math.max(a.length, b.length);
  if (b.length >= 5 && a.includes(b) && a.length <= b.length * 1.4 + 3) s = Math.max(s, 0.8 + 0.2 * (b.length / a.length));
  if (a.length >= 5 && b.startsWith(a)) s = Math.max(s, 0.55 + 0.4 * (a.length / b.length));
  return s;
}
