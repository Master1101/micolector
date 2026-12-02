// Cliente de nuestra API. La app nunca consulta fuentes externas directamente.
const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:3001").replace(/\/$/, "");

export interface Game { id: number; name: string; products: number }

export interface SearchResult {
  id: number; name: string; number: string | null; rarity: string | null; is_card: boolean;
  image_url: string | null; set_id: number; set_name: string; game_id: number; game_name: string;
  sub_type: string | null; market: number | null; low: number | null;
}

export interface Price {
  sub_type: string; source: string; low: number | null; mid: number | null; high: number | null;
  market: number | null; direct_low: number | null; currency: string; updated_at: string;
}

export interface HistoryPoint { sub_type: string; source: string; week: string; market: number | null }

export interface Card {
  id: number; name: string; number: string | null; rarity: string | null; is_card: boolean;
  image_url: string | null; tcgplayer_url: string | null; extended: Record<string, string>;
  set_id: number; set_name: string; set_code: string | null; published_on: string | null;
  game_id: number; game_name: string; prices: Price[]; history: HistoryPoint[];
}

async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, { signal });
  if (!res.ok) throw new Error(`Error ${res.status}`);
  return res.json() as Promise<T>;
}

export const api = {
  games: () => get<{ games: Game[] }>("/games").then((r) => r.games),
  search: (q: string, opts: { game?: number; cardsOnly?: boolean }, signal?: AbortSignal) => {
    const params = new URLSearchParams({ q, limit: "40" });
    if (opts.game) params.set("game", String(opts.game));
    if (opts.cardsOnly) params.set("cards", "1");
    return get<{ results: SearchResult[] }>(`/search?${params}`, signal).then((r) => r.results);
  },
  card: (id: number) => get<Card>(`/cards/${id}`),
};

export function money(v: number | null | undefined, currency = "USD") {
  if (v === null || v === undefined) return "—";
  return new Intl.NumberFormat("es-MX", { style: "currency", currency, minimumFractionDigits: 2 }).format(v);
}
