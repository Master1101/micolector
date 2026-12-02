// Agregar en lote: el usuario pega una lista ("3x Charizard 4/102", "Pikachu x2", "Booster Box Team Up")
// y para cada línea buscamos los productos más parecidos para que elija y agregue todo de una vez.
import { AuthError } from "./auth.js";
import { searchProducts } from "./queries.js";

export const MAX_LINES = 50;

/** Separa la cantidad del texto: "3x Pikachu", "3 x Pikachu", "Pikachu x3", "Pikachu ×3" o "3 Pikachu". */
export function parseLine(raw: string): { qty: number; text: string } | null {
  let text = raw.replace(/^[\s\-*•·]+/, "").replace(/\s+/g, " ").trim();
  if (!text) return null;
  let qty = 1;
  const pre = text.match(/^(\d{1,4})\s*[x×]\s*(.+)$/i) ?? text.match(/^(\d{1,3})\s+(?=[^\d\s])(.+)$/);
  const post = text.match(/^(.+?)\s*[x×]\s*(\d{1,4})$/i);
  if (pre) { qty = Number(pre[1]); text = pre[2]; }
  else if (post) { qty = Number(post[2]); text = post[1]; }
  qty = Math.min(Math.max(qty, 1), 9999);
  text = text.trim();
  return text.length >= 2 ? { qty, text } : null;
}

export async function matchLines(lines: unknown, game?: number) {
  if (!Array.isArray(lines)) throw new AuthError(400, "Pega tu lista, una carta por línea.");
  const parsed = lines.filter((l): l is string => typeof l === "string").map(parseLine).filter((x) => x !== null);
  if (parsed.length === 0) throw new AuthError(400, "Pega tu lista, una carta por línea.");
  if (parsed.length > MAX_LINES) throw new AuthError(400, `Máximo ${MAX_LINES} líneas a la vez.`);
  const out = [];
  for (const p of parsed) {
    const candidates = await searchProducts({ q: p.text.slice(0, 100), game, limit: 4 });
    out.push({ query: p.text, quantity: p.qty, candidates });
  }
  return { lines: out };
}
