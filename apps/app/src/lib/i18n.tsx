// Idioma del sitio (español o inglés). Los textos se escriben en español dentro de tr("…") y la traducción al
// inglés vive en i18n-en.ts, con el texto en español como llave. Lo que no tenga traducción se ve en español
// (la prueba scripts/i18n-check.mjs avisa si falta alguna). Los nombres de cartas y sets NO se traducen.
//
// Idioma por defecto: el que el usuario eligió > el idioma del dispositivo (es/en) > el país (región del idioma
// o zona horaria; países de habla hispana → español) > inglés.
import { createContext, Fragment, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Platform } from "react-native";
import { EN, EN_PATTERNS } from "./i18n-en";
import { deviceLocales, guessCountry, SPANISH_COUNTRIES } from "./region";

export type Lang = "es" | "en";
export const LANGS: { code: Lang; label: string }[] = [
  { code: "es", label: "Español" },
  { code: "en", label: "English" },
];

const KEY = "micolector.lang";

function readSaved(): Lang | null {
  if (Platform.OS !== "web") return null;
  try {
    const v = globalThis.localStorage?.getItem(KEY);
    return v === "es" || v === "en" ? v : null;
  } catch {
    return null;
  }
}

/** ?lang=en en la URL (para compartir la versión en inglés). */
function fromUrl(): Lang | null {
  if (Platform.OS !== "web" || typeof location === "undefined") return null;
  const v = new URLSearchParams(location.search).get("lang");
  return v === "es" || v === "en" ? v : null;
}

export function detectLang(): Lang {
  for (const l of deviceLocales()) {
    const base = l.toLowerCase().split(/[-_]/)[0];
    if (base === "es" || base === "en") return base;
  }
  const country = guessCountry();
  return country && SPANISH_COUNTRIES.has(country) ? "es" : "en";
}

let current: Lang = fromUrl() ?? readSaved() ?? detectLang();

export function getLang(): Lang {
  return current;
}

/** Formato de números y fechas del idioma actual. */
export function locale(): string {
  return current === "en" ? "en-US" : "es-MX";
}

type Vars = Record<string, string | number>;

function fill(s: string, vars?: Vars) {
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;
}

/**
 * Traduce un texto escrito en español. Variables con {nombre}: tr("Hace {n} días", { n: 3 }).
 * Funciona fuera de componentes; al cambiar de idioma la app se vuelve a montar (o se recarga en la web).
 */
export function tr(es: string, vars?: Vars): string {
  if (current === "es") return fill(es, vars);
  const en = EN[es];
  if (en !== undefined) return fill(en, vars);
  // Mensajes que llegan ya armados (p. ej. errores de la API con números): se traducen por patrón.
  for (const [re, to] of EN_PATTERNS) if (re.test(es)) return es.replace(re, to);
  return fill(es, vars);
}

/** Singular o plural: trn(n, "{n} carta", "{n} cartas"). */
export function trn(n: number, one: string, many: string, vars?: Vars): string {
  return tr(n === 1 ? one : many, { n: n.toLocaleString(locale()), ...vars });
}

interface LangState {
  lang: Lang;
  setLang: (l: Lang) => void;
}

const Ctx = createContext<LangState>({ lang: current, setLang: () => {} });

function applyDocument(l: Lang) {
  if (Platform.OS === "web" && typeof document !== "undefined") document.documentElement.lang = l === "en" ? "en" : "es-MX";
}

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setState] = useState<Lang>(current);
  useEffect(() => applyDocument(current), []);

  const setLang = useCallback((l: Lang) => {
    if (l === current) return;
    current = l;
    if (Platform.OS === "web") {
      try {
        globalThis.localStorage?.setItem(KEY, l);
      } catch {
        // sin almacenamiento: dura esta visita
      }
      // En la web se recarga la misma página: todos los textos (y títulos de pestaña) salen en el idioma nuevo.
      if (typeof location !== "undefined") {
        const url = new URL(location.href);
        url.searchParams.delete("lang");
        location.replace(url.toString());
        return;
      }
    }
    applyDocument(l);
    setState(l);
  }, []);

  const value = useMemo(() => ({ lang, setLang }), [lang, setLang]);
  // En el celular, cambiar la llave vuelve a montar la app con el idioma nuevo.
  return (
    <Ctx.Provider value={value}>
      <LangKey k={lang}>{children}</LangKey>
    </Ctx.Provider>
  );
}

function LangKey({ k, children }: { k: string; children: ReactNode }) {
  return <Fragment key={k}>{children}</Fragment>;
}

export function useLang() {
  return useContext(Ctx);
}
