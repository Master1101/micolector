import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Platform } from "react-native";
import { api } from "@/lib/api";

export type Currency = "USD" | "MXN";

interface CurrencyState {
  currency: Currency;
  rate: number | null; // MXN por 1 USD
  setCurrency: (c: Currency) => void;
}

const Ctx = createContext<CurrencyState>({ currency: "USD", rate: null, setCurrency: () => {} });
const KEY = "micolector.currency";

function readSaved(): Currency | null {
  if (Platform.OS !== "web") return null;
  try {
    const v = globalThis.localStorage?.getItem(KEY);
    return v === "MXN" || v === "USD" ? v : null;
  } catch {
    return null;
  }
}

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const [currency, setState] = useState<Currency>(() => readSaved() ?? "MXN");
  const [rate, setRate] = useState<number | null>(null);

  useEffect(() => {
    api.fx().then((r) => setRate(r.MXN ?? null)).catch(() => setRate(null));
  }, []);

  const setCurrency = useCallback((c: Currency) => {
    setState(c);
    if (Platform.OS === "web") {
      try {
        globalThis.localStorage?.setItem(KEY, c);
      } catch {
        // sin almacenamiento: solo dura esta visita
      }
    }
  }, []);

  const value = useMemo(() => ({ currency, rate, setCurrency }), [currency, rate, setCurrency]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCurrency() {
  return useContext(Ctx);
}

/** Formateador de precios (los precios vienen en USD). Si no hay tipo de cambio, muestra dólares. */
export function useMoney() {
  const { currency, rate } = useCurrency();
  return useCallback(
    (usd: number | null | undefined, opts?: { compact?: boolean }) => {
      if (usd === null || usd === undefined) return "—";
      const cur = currency === "MXN" && rate ? "MXN" : "USD";
      const v = cur === "MXN" ? usd * rate! : usd;
      const compact = opts?.compact && Math.abs(v) >= 10000;
      return new Intl.NumberFormat("es-MX", {
        style: "currency",
        currency: cur,
        currencyDisplay: "narrowSymbol",
        notation: compact ? "compact" : "standard",
        minimumFractionDigits: compact ? 0 : 2,
        maximumFractionDigits: compact ? 1 : 2,
      }).format(v) + ` ${cur}`;
    },
    [currency, rate],
  );
}
