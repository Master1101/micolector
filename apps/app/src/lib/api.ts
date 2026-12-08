// Cliente de nuestra API. La app nunca consulta fuentes externas directamente.
import { Platform } from "react-native";
import { locale, tr } from "@/lib/i18n";

// Web en desarrollo usa la API local; en celular (Expo Go o la app instalada) la de producción,
// porque "localhost" ahí sería el propio teléfono. EXPO_PUBLIC_API_URL siempre manda.
const API_URL = (
  process.env.EXPO_PUBLIC_API_URL ?? (Platform.OS === "web" ? "http://localhost:3001" : "https://micolector.ogcmaster11.workers.dev/api")
).replace(/\/$/, "");

/** Fotos de sitios que no se dejan mostrar desde otro dominio: pasan por nuestra API (/img). */
const PROXIED = /^https:\/\/www\.(unionarena-tcg|onepiece-cardgame|gundam-gcg)\.com\//;
export function imageSrc(url: string | null): string | null {
  return url && PROXIED.test(url) ? `${API_URL}/img?u=${encodeURIComponent(url)}` : url;
}

/** Siempre por nuestra API (para leer los pixeles de la imagen en un canvas, como hace el escáner). */
export function proxiedImage(url: string) {
  return `${API_URL}/img?u=${encodeURIComponent(url)}`;
}

/**
 * Analítica anónima: cuenta una visita a este tipo de página. Nunca falla ni espera.
 * Además manda, sin identificar a nadie: de qué sitio llegó (solo el dominio, una vez por visita), si es la primera
 * vez que este navegador entra (una marca "ya vino", no un identificador), si hay sesión y el idioma.
 */
let refSent = false;
export function trackView(path: string) {
  try {
    let ref: string | undefined, nuevo = false, lang: string | undefined;
    if (typeof window !== "undefined" && typeof document !== "undefined") {
      lang = navigator.language;
      if (!refSent) {
        refSent = true;
        const utm = new URLSearchParams(location.search).get("utm_source");
        let host = "";
        try { host = document.referrer ? new URL(document.referrer).hostname : ""; } catch {}
        ref = utm || (host && host !== location.hostname ? host : undefined);
      }
      try {
        if (!localStorage.getItem("mc_visto")) { nuevo = true; localStorage.setItem("mc_visto", "1"); }
      } catch {}
    }
    fetch(`${API_URL}/events/view`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ path, ref, nuevo, cuenta: !!sessionToken, lang }), keepalive: true,
    }).catch(() => {});
  } catch {}
}

/**
 * Monitoreo de errores propio: manda a nuestra API los errores de la web (máx. 5 por visita, sin repetir).
 * No manda datos de la cuenta; la API además borra correos y tokens del texto.
 */
const reported = new Set<string>();
export function reportError(error: unknown, path?: string) {
  try {
    const e = error instanceof Error ? error : new Error(typeof error === "string" ? error : JSON.stringify(error));
    const key = e.message.slice(0, 200);
    if (reported.size >= 5 || reported.has(key)) return;
    reported.add(key);
    const where = path ?? (typeof location !== "undefined" ? location.pathname : "");
    fetch(`${API_URL}/events/error`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: e.message, stack: e.stack?.slice(0, 2000), path: where }), keepalive: true,
    }).catch(() => {});
  } catch {}
}

/** En la web: atrapa errores sueltos y promesas rechazadas sin atrapar. */
export function watchErrors() {
  if (Platform.OS !== "web" || typeof window === "undefined") return;
  const onError = (ev: ErrorEvent) => {
    // Errores de scripts de otros dominios (extensiones del navegador) llegan sin datos: no sirven.
    if (!ev.error && /^Script error/.test(ev.message)) return;
    reportError(ev.error ?? ev.message);
  };
  const onRejection = (ev: PromiseRejectionEvent) => {
    const r = ev.reason;
    // Fallas de red (sin internet) no son errores de la app.
    if (r instanceof TypeError && /fetch|network|load failed/i.test(r.message)) return;
    if (r?.name === "AbortError") return;
    reportError(r);
  };
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  return () => {
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
  };
}

export interface Game {
  id: number; name: string; products: number;
  /** Para la vista de juegos en Buscar: cuántos sets tiene e imágenes de sus cartas más caras recientes. */
  sets?: number; images?: string[];
}

export interface GameSet {
  id: number; name: string; code: string | null; published_on: string | null; products: number; cards: number;
  value: number | null; change_pct: number | null; image_url: string | null;
  /** Portada del set en TCGplayer o foto del producto japonés; puede no existir (la app cae a fan o image_url). */
  banner_url: string | null;
  /** Set japonés sin portada: fotos de sus cartas para el abanico. */
  fan?: string[] | null;
}

export interface SearchResult {
  id: number; name: string; number: string | null; rarity: string | null; is_card: boolean;
  image_url: string | null; set_id: number; set_name: string; game_id: number; game_name: string;
  sub_type: string | null; market: number | null; change_pct: number | null;
  /** Sin ventas: market es el precio del listado más barato. */
  listed?: boolean;
}

/** Candidato del escáner: un producto y qué tanto se parece su nombre a lo leído. */
export type ScanCandidate = Omit<SearchResult, "is_card" | "sub_type"> & { score: number };

export type Sort = "relevance" | "price_desc" | "price_asc" | "change_desc" | "change_asc" | "name" | "newest" | "number";

export type Kind = "all" | "cards" | "sealed";

export interface SearchFilters {
  q?: string;
  game?: number;
  set?: number;
  rarity?: string;
  variant?: string;
  /** cards = solo cartas, sealed = solo sellado, all = todo. Sin valor: todo si hay texto, cartas si no. */
  kind?: Kind;
  min?: number;
  max?: number;
  sort?: Sort;
}

export interface FilterOptions {
  rarities: { value: string; count: number }[];
  sets: { id: number; name: string; published_on: string | null }[];
  variants: { value: string; count: number }[];
}

export interface Price {
  sub_type: string; source: string; low: number | null; mid: number | null; high: number | null;
  market: number | null; market_prev: number | null; change_pct: number | null;
  direct_low: number | null; currency: string; updated_at: string;
}

export interface HistoryPoint { sub_type: string; source: string; week: string; market: number | null }

export interface Card {
  id: number; name: string; number: string | null; rarity: string | null; is_card: boolean;
  image_url: string | null; tcgplayer_url: string | null; extended: Record<string, string>;
  set_id: number; set_name: string; set_code: string | null; published_on: string | null;
  game_id: number; game_name: string; prices: Price[]; history: HistoryPoint[];
  stats: { ret_1w: number | null; ret_4w: number | null; ret_8w: number | null; vol: number | null;
           avg_8w: number | null; vs_avg: number | null; weeks: number } | null;
  /** La misma carta (mismo número) en el otro idioma: One Piece en inglés <-> One Piece (Japón). */
  /** Liga a la carta en PriceCharting cuando su precio viene de ahí (piden citar la fuente). */
  pc_url?: string | null;
  other_versions?: { lang: "jp" | "en"; game_id: number;
    cards: { id: number; name: string; image_url: string | null; set_name: string; market: number | null; listed?: boolean }[] } | null;
}

/** Error de la API con el mensaje en español que manda el servidor. */
export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

// Token de sesión; lo fija AuthProvider al iniciar sesión o al cargar la app.
let sessionToken: string | null = null;
export function setSessionToken(token: string | null) {
  sessionToken = token;
}

/**
 * En la web, index.html pide los datos de la primera pantalla mientras baja el JavaScript (ver
 * scripts/web-static.mjs). La primera vez que la app pide esa misma URL usa esa respuesta en vez de esperar otra.
 */
function takePreloaded(url: string): Promise<Response> | undefined {
  if (Platform.OS !== "web" || typeof window === "undefined") return undefined;
  const pre = (window as { __mcPre?: Record<string, Promise<Response>> }).__mcPre;
  const p = pre?.[url];
  if (p) delete pre[url];
  return p;
}

async function request<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (sessionToken) headers.authorization = `Bearer ${sessionToken}`;
  const res = await ((method === "GET" && takePreloaded(`${API_URL}${path}`)) ||
    fetch(`${API_URL}${path}`, { method, headers, signal, body: body === undefined ? undefined : JSON.stringify(body) }));
  if (!res.ok) {
    const msg = await res.json().then((j: { error?: string }) => j.error).catch(() => undefined);
    throw new ApiError(res.status, tr(msg ?? `Error ${res.status}`));
  }
  return res.json() as Promise<T>;
}

const get = <T,>(path: string, signal?: AbortSignal) => request<T>("GET", path, undefined, signal);

export const PAGE_SIZE = 40;

export const api = {
  games: () => get<{ games: Game[] }>("/games").then((r) => r.games),
  gameSets: (game: number) => get<{ sets: GameSet[] }>(`/games/${game}/sets`).then((r) => r.sets),
  filters: (game: number, set?: number) => get<FilterOptions>(`/filters?game=${game}${set ? `&set=${set}` : ""}`),
  sets: (q: string, game?: number, signal?: AbortSignal) =>
    get<{ sets: SetHit[] }>(`/sets?q=${encodeURIComponent(q)}${game ? `&game=${game}` : ""}`, signal).then((r) => r.sets),
  set: (id: number) => get<SetInfo>(`/sets/${id}`),
  search: (f: SearchFilters, offset = 0, signal?: AbortSignal) => {
    const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(offset) });
    if (f.q) params.set("q", f.q);
    if (f.game) params.set("game", String(f.game));
    if (f.set) params.set("set", String(f.set));
    if (f.rarity) params.set("rarity", f.rarity);
    if (f.variant) params.set("variant", f.variant);
    if (f.kind === "cards") params.set("cards", "1");
    if (f.kind === "sealed") params.set("sealed", "1");
    if (f.min !== undefined) params.set("min", String(f.min));
    if (f.max !== undefined) params.set("max", String(f.max));
    if (f.sort) params.set("sort", f.sort);
    return get<{ results: SearchResult[] }>(`/search?${params}`, signal).then((r) => r.results);
  },
  card: (id: number) => get<Card>(`/cards/${id}`),
  ebay: (id: number, lang: "en" | "jp" | "both" = "en") => get<EbaySales>(`/cards/${id}/ebay${lang === "en" ? "" : `?lang=${lang}`}`),
  graded: (id: number, grade?: string) => get<Graded>(`/cards/${id}/graded${grade ? `?grade=${grade}` : ""}`),
  alerts: () => get<Alerts>("/alerts"),
  createAlert: (a: { product_id: number; sub_type?: string; direction: "below" | "above"; target: number }) =>
    request<{ id: number }>("POST", "/alerts", a),
  deleteAlert: (id: number) => request<{ ok: true }>("DELETE", `/alerts/${id}`),
  alertsSeen: () => request<{ ok: true }>("POST", "/alerts/seen", {}),
  pushKey: () => get<{ key: string }>("/push/key"),
  pushDevices: () => get<{ devices: number }>("/push"),
  pushSubscribe: (b: { subscription: unknown; lang: string; currency: string }) => request<{ ok: true }>("POST", "/push/subscribe", b),
  pushUnsubscribe: (endpoint: string) => request<{ ok: true }>("POST", "/push/unsubscribe", { endpoint }),
  pushTest: () => request<{ sent: number; devices: number }>("POST", "/push/test", {}),
  register: (email: string, password: string, name?: string) =>
    request<{ token: string; user: User }>("POST", "/auth/register", { email, password, name }),
  login: (email: string, password: string) => request<{ token: string; user: User }>("POST", "/auth/login", { email, password }),
  logout: () => request<{ ok: true }>("POST", "/auth/logout", {}),
  forgotPassword: (email: string) => request<{ ok: true }>("POST", "/auth/forgot", { email }),
  resetPassword: (token: string, password: string) => request<{ token: string; user: User }>("POST", "/auth/reset", { token, password }),
  me: () => get<{ user: User }>("/me").then((r) => r.user),
  updateMe: (name: string) => request<{ user: User }>("PATCH", "/me", { name }).then((r) => r.user),
  changePassword: (current: string, next: string) =>
    request<{ ok: true; closed_sessions: number }>("POST", "/me/password", { current, next }),
  logoutOthers: () => request<{ ok: true; closed_sessions: number }>("POST", "/me/logout-others", {}),
  deleteAccount: (password: string) => request<{ ok: true }>("POST", "/me/delete", { password }),
  support: (m: { email?: string; topic: string; message: string; website?: string }) => request<{ ok: true }>("POST", "/support", m),
  /** `p`: id de un portafolio o "all" (todos juntos). */
  portfolio: (p: PortfolioKey = "all") => get<Portfolio>(`/portfolio?p=${p}`),
  portfolioHistory: (weeks = 26, p: PortfolioKey = "all") => get<PortfolioHistory>(`/portfolio/history?weeks=${weeks}&p=${p}`),
  portfolioSets: (set?: number, p: PortfolioKey = "all") => get<SetProgress>(`/portfolio/sets?p=${p}${set ? `&set=${set}` : ""}`),
  portfolios: () => get<{ portfolios: PortfolioSummary[] }>("/portfolios").then((r) => r.portfolios),
  createPortfolio: (name: string) => request<PortfolioSummary>("POST", "/portfolios", { name }),
  renamePortfolio: (id: number, name: string) => request<{ ok: true }>("PATCH", `/portfolios/${id}`, { name }),
  deletePortfolio: (id: number, moveTo?: number) =>
    request<{ ok: true }>("DELETE", `/portfolios/${id}${moveTo ? `?move_to=${moveTo}` : ""}`),
  moveItems: (ids: number[], portfolioId: number, copy = false) =>
    request<{ moved: number }>("POST", "/portfolio/items/move", { ids, portfolio_id: portfolioId, copy }),
  removeItems: (ids: number[]) => request<{ removed: number }>("POST", "/portfolio/items/delete", { ids }),
  matchLines: (lines: string[]) =>
    request<{ lines: { query: string; quantity: number; candidates: SearchResult[] }[] }>("POST", "/portfolio/match", { lines }),
  scanMatch: (lines: string[], codes: string[], weak: string[] = [], game?: number) =>
    request<{ lines: ScanCandidate[][]; codes: Record<string, ScanCandidate[]>; game: number | null }>("POST", "/scan/match", { lines, codes, weak, game }),
  addToPortfolio: (items: { product_id: number; sub_type?: string; quantity?: number }[], portfolioId?: number) =>
    request<{ added: number; portfolio_id: number }>("POST", "/portfolio/items", { items, portfolio_id: portfolioId }),
  cardHoldings: (productId: number) => get<{ items: CardHolding[] }>(`/portfolio/card/${productId}`).then((r) => r.items),
  setQuantity: (id: number, quantity: number) => request<{ ok: true }>("PATCH", `/portfolio/items/${id}`, { quantity }),
  removeFromPortfolio: (id: number) => request<{ ok: true }>("DELETE", `/portfolio/items/${id}`),
  explore: (game?: number) => get<Explore>(`/explore${game ? `?game=${game}` : ""}`),
  /** Índice por periodo. 6 y 12 meses piden sesión con plan Coleccionista (403 si no). */
  exploreHistory: (period: string, game?: number) =>
    get<ExploreHistory>(`/explore/history?period=${period}${game ? `&game=${game}` : ""}`),
  fx: () => get<{ rates: Record<string, number> }>("/fx").then((r) => r.rates),
  geo: () => get<{ country: string | null }>("/geo"),
};

export interface User { id: number; email: string; name: string | null; plan?: string }

export type PortfolioKey = number | "all";

export interface PortfolioSummary { id: number; name: string; items: number; cards: number; value: number }

/** Una entrada del portafolio de la carta que estás viendo. */
export interface CardHolding { id: number; portfolio_id: number; portfolio_name: string; sub_type: string; quantity: number }

export interface PortfolioItem {
  id: number; portfolio_id: number; portfolio_name: string; product_id: number; sub_type: string; quantity: number; added_at: string;
  name: string; number: string | null; rarity: string | null; is_card: boolean; image_url: string | null;
  set_id: number; set_name: string; game_name: string;
  market: number | null; market_prev: number | null; change_pct: number | null;
  /** Sin ventas: market es el precio del listado más barato. */
  listed?: boolean;
}

export interface Portfolio {
  items: PortfolioItem[];
  summary: { value: number; change_pct: number | null; items: number; cards: number };
}

export interface SetHit {
  id: number; name: string; code: string | null; published_on: string | null; game_name: string; products: number;
  banner_url: string | null;
}

export interface SetInfo {
  id: number; name: string; code: string | null; published_on: string | null; game_id: number; game_name: string;
  products: number; cards: number; value: number | null; change_pct: number | null;
  banner_url: string | null;
  /** Set japonés sin portada: fotos de sus cartas para el abanico. */
  fan?: string[] | null;
}

export interface ExploreCard {
  id: number; name: string; number: string | null; rarity: string | null; image_url: string | null;
  sub_type: string | null; set_name: string; game_name: string; market: number;
  ret_1w: number | null; ret_4w: number | null; ret_8w: number | null; vol: number | null;
  avg_8w: number | null; vs_avg: number | null; spark: number[];
}

export interface ExploreSet {
  id: number; name: string; published_on: string | null; game_name: string; value: number;
  change_pct: number | null; cards: number; top_image: string | null; top_name: string | null;
  /** Portada de TCGplayer o foto del producto japonés (puede no existir). */
  banner_url?: string | null;
  /** Set japonés sin portada: fotos de sus cartas para el abanico. */
  fan?: string[] | null;
}

export interface ExplorePeriod { key: string; label: string; weeks: number; pro: boolean }

export interface ExploreHistory {
  game: number; weeks: number; history_weeks: number;
  index: { series: { week: string; value: number }[]; change: number | null };
  markets: { id: number; series: number[]; change: number | null }[];
}

export interface Explore {
  game: number;
  /** Periodos de la gráfica; los `pro` son del plan Coleccionista. */
  periods?: ExplorePeriod[];
  /** true = lo de paga está abierto para todos (interruptor PRO_ABIERTO). */
  pro_open?: boolean;
  /** Semanas de historial guardadas en total. */
  history_weeks?: number;
  index: { series: { week: string; value: number }[]; change_1w: number | null; change_4w: number | null; change_8w: number | null };
  markets: { id: number; name: string; series: number[]; change_1w: number | null; change_8w: number | null }[];
  gainers: ExploreCard[]; losers: ExploreCard[]; momentum: ExploreCard[]; dips: ExploreCard[];
  blue_chips: ExploreCard[]; volatile: ExploreCard[]; valuable: ExploreCard[];
  hot_sets: ExploreSet[]; new_sets: ExploreSet[];
}

export function money(v: number | null | undefined, currency = "USD") {
  if (v === null || v === undefined) return "—";
  return new Intl.NumberFormat(locale(), { style: "currency", currency, minimumFractionDigits: 2 }).format(v);
}

/** "+12.5%" / "−3.0%"; null si no hay dato. */
export function pct(v: number | null | undefined) {
  if (v === null || v === undefined) return null;
  return `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}%`;
}

/** Cuántas cartas distintas de cada set tienes, y cuánto valen las que faltan (USD). */
export interface SetProgress {
  sets: { set_id: number; set_name: string; game_name: string; owned: number; total: number; missing_value: number }[];
}

/** Valor semanal de lo que tienes hoy (cada carta con su último precio conocido en esa semana). */
export interface PortfolioHistory {
  weeks: number;
  points: { week: string; value: number; priced: number }[];
}

/** Últimas ventas en eBay (precios en USD). pending = aún no se consultan; none = sin ventas; blocked/error = no se pudo. */
/** Certificadas PSA de una carta: mediana de sus últimas 3 ventas en eBay por grado. */
export interface Graded {
  lang: "en" | "jp";
  grades: { grade: string; label: string; status: EbaySales["status"]; avg: number | null; sales: EbaySales["sales"]; fetched_at: string | null; source?: "pricecharting" | "ebay" }[];
}

/** Variante certificada del portafolio ("PSA 10"): su precio viene de eBay, no de TCGplayer. */
export const isGraded = (subType: string) => /^PSA\s?\d+$/i.test(subType);

export interface EbaySales {
  lang: "en" | "jp" | "both";
  status: "pending" | "ok" | "none" | "blocked" | "error";
  avg: number | null;
  sales: { price: number; date: string | null; title: string }[];
  fetched_at: string | null;
}

/** Juegos con versión japonesa propia (igual que en la API). 85 = Pokémon (Japón) y 10xx = juegos japoneses de lista oficial, solo japoneses. */
export const JP_GAMES = new Set([1, 2, 16, 20, 27, 63, 68, 73, 80, 81, 85, 86, 1063, 1068, 1080, 1081, 1086]);
export const JP_ONLY_GAMES = new Set([85, 1063, 1068, 1080, 1081, 1086]);

/** Alerta de precio (precios en USD). triggered_at queda la primera vez que el precio cruza el objetivo. */
export interface PriceAlert {
  id: number; product_id: number; sub_type: string; direction: "below" | "above"; target: number;
  created_at: string; triggered_at: string | null; triggered_price: number | null; seen: boolean;
  name: string; number: string | null; image_url: string | null; set_name: string; game_name: string; market: number | null;
}
export interface Alerts { alerts: PriceAlert[]; plan: string; limit: number; unseen: number }
