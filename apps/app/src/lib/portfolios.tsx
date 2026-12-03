// Portafolios del usuario, compartidos por todas las pantallas: la lista (con valor), cuál se está viendo
// y a cuál se agregan las cartas. Se recuerda en este navegador cuál eligió la última vez.
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { Platform } from "react-native";
import { api, type PortfolioKey, type PortfolioSummary } from "@/lib/api";
import { useAuth } from "@/lib/auth";

const VIEW_KEY = "micolector.portafolio.ver";
const TARGET_KEY = "micolector.portafolio.destino";

function read(key: string): string | null {
  if (Platform.OS !== "web") return null;
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}
function write(key: string, v: string) {
  if (Platform.OS !== "web") return;
  try {
    globalThis.localStorage?.setItem(key, v);
  } catch {
    // sin almacenamiento
  }
}

interface State {
  list: PortfolioSummary[] | null;
  /** Lo que se ve en Portafolio: uno o todos juntos. */
  view: PortfolioKey;
  /** A dónde se agregan las cartas desde Buscar, la ficha o el lote. */
  target: number | null;
}

const initialView = read(VIEW_KEY);
let state: State = {
  list: null,
  view: initialView && initialView !== "all" && Number(initialView) > 0 ? Number(initialView) : "all",
  target: Number(read(TARGET_KEY)) || null,
};
const listeners = new Set<() => void>();
function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

let loading: Promise<void> | null = null;
/** Vuelve a pedir la lista (después de agregar, mover o borrar). */
export function refreshPortfolios() {
  loading ??= api
    .portfolios()
    .then((list) => {
      // Si lo elegido ya no existe (se borró o es otra cuenta), se vuelve a "todos" y al primero.
      const ids = new Set(list.map((p) => p.id));
      set({
        list,
        view: state.view !== "all" && !ids.has(state.view) ? "all" : state.view,
        target: state.target && ids.has(state.target) ? state.target : list[0]?.id ?? null,
      });
    })
    .catch(() => {})
    .finally(() => { loading = null; });
  return loading;
}

export function usePortfolios() {
  const { user } = useAuth();
  const s = useSyncExternalStore(subscribe, () => state, () => state);
  useEffect(() => {
    if (!user) {
      if (state.list) set({ list: null });
      return;
    }
    if (!state.list) refreshPortfolios();
  }, [user]);

  const setView = useCallback((view: PortfolioKey) => {
    write(VIEW_KEY, String(view));
    // Ver un portafolio también lo vuelve el destino de lo que agregues.
    if (view !== "all") write(TARGET_KEY, String(view));
    set(view === "all" ? { view } : { view, target: view });
  }, []);
  const setTarget = useCallback((target: number) => {
    write(TARGET_KEY, String(target));
    set({ target });
  }, []);

  const list = user ? s.list : null;
  const target = list?.find((p) => p.id === s.target) ?? list?.[0] ?? null;
  return { list, view: s.view, target, setView, setTarget, refresh: refreshPortfolios };
}
