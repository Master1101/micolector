// Moneda para ver precios. Los precios vienen en dólares y se convierten con el tipo de cambio de la semana (/fx).
// Moneda por defecto: la que el usuario eligió > la de su país (región del idioma, zona horaria o IP) > MXN.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Platform } from "react-native";
import { api } from "@/lib/api";
import { locale } from "@/lib/i18n";
import { currencyForCountry, guessCountry } from "@/lib/region";

export type Currency = string;

interface CurrencyState {
  currency: Currency;
  /** Unidades de la moneda elegida por 1 USD (null = no hay tipo de cambio: se muestran dólares). */
  rate: number | null;
  /** Todas las monedas que se pueden elegir, las más usadas primero. */
  currencies: Currency[];
  setCurrency: (c: Currency) => void;
}

const Ctx = createContext<CurrencyState>({ currency: "USD", rate: null, currencies: ["USD"], setCurrency: () => {} });
const KEY = "micolector.currency";

// Orden del selector: las de la región primero, luego el resto por orden alfabético.
const FIRST = ["MXN", "USD", "EUR", "CAD", "GBP", "JPY", "ARS", "CLP", "COP", "PEN", "BRL", "UYU", "GTQ", "CRC", "DOP"];

function readSaved(): Currency | null {
  if (Platform.OS !== "web") return null;
  try {
    const v = globalThis.localStorage?.getItem(KEY);
    return v && /^[A-Z]{3}$/.test(v) ? v : null;
  } catch {
    return null;
  }
}

const guessed = currencyForCountry(guessCountry());

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const saved = useMemo(readSaved, []);
  const [currency, setState] = useState<Currency>(() => saved ?? guessed ?? "MXN");
  const [rates, setRates] = useState<Record<string, number> | null>(null);

  useEffect(() => {
    api.fx().then((r) => setRates({ ...r, USD: 1 })).catch(() => setRates(null));
    // Sin elección guardada, el país que ve el servidor (por IP) manda sobre la adivinanza local.
    if (!saved && Platform.OS === "web") {
      api.geo().then((g) => {
        const c = currencyForCountry(g.country);
        if (c) setState(c);
      }).catch(() => {});
    }
  }, [saved]);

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

  const currencies = useMemo(() => {
    const all = Object.keys(rates ?? { USD: 1, MXN: 1 });
    return [...FIRST.filter((c) => all.includes(c)), ...all.filter((c) => !FIRST.includes(c)).sort()];
  }, [rates]);

  // Mientras llegan los tipos de cambio (o si la moneda no tiene), se muestran dólares.
  const rate = currency === "USD" ? 1 : (rates?.[currency] ?? null);
  const value = useMemo(
    () => ({ currency: rate ? currency : "USD", rate: currency === "USD" ? null : rate, currencies, setCurrency }),
    [currency, rate, currencies, setCurrency],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCurrency() {
  return useContext(Ctx);
}

/** Factor para convertir dólares a la moneda que se muestra (1 si son dólares). */
export function useFx() {
  const { rate } = useCurrency();
  return rate ?? 1;
}

/** Nombre de la moneda en el idioma actual ("peso mexicano" / "Mexican peso"). */
export function currencyName(code: string): string {
  try {
    const name = new Intl.DisplayNames([locale()], { type: "currency" }).of(code);
    return name ? name.charAt(0).toUpperCase() + name.slice(1) : code;
  } catch {
    return code;
  }
}

/** Formatea un monto que ya está en la moneda indicada, con su código al final ("$1,234.50 MXN", "¥1,500 JPY"). */
export function formatMoney(v: number, cur: string, opts?: { compact?: boolean }) {
  const compact = opts?.compact && Math.abs(v) >= 10000;
  const loc = locale();
  let digits = 2;
  try {
    digits = new Intl.NumberFormat(loc, { style: "currency", currency: cur }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    // moneda desconocida para Intl: dos decimales
  }
  // Montos grandes en monedas "chicas" (pesos colombianos, wones…) no necesitan centavos.
  if (Math.abs(v) >= 100000) digits = 0;
  try {
    return (
      new Intl.NumberFormat(loc, {
        style: "currency",
        currency: cur,
        currencyDisplay: "narrowSymbol",
        notation: compact ? "compact" : "standard",
        minimumFractionDigits: compact ? 0 : digits,
        maximumFractionDigits: compact ? 1 : digits,
      }).format(v) + ` ${cur}`
    );
  } catch {
    return `${v.toFixed(2)} ${cur}`;
  }
}

/** Formateador de precios (los precios vienen en USD). Si no hay tipo de cambio, muestra dólares. */
export function useMoney() {
  const { currency, rate } = useCurrency();
  return useCallback(
    (usd: number | null | undefined, opts?: { compact?: boolean }) => {
      if (usd === null || usd === undefined) return "—";
      const cur = rate ? currency : "USD";
      return formatMoney(rate ? usd * rate : usd, cur, opts);
    },
    [currency, rate],
  );
}
