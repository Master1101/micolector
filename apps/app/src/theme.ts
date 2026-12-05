// Temas del sitio. "Holo" es la identidad original: tinta violeta casi negra, lavanda y un degradado foil
// (aqua, lavanda, rosa, ámbar) para lo más importante. Los demás son temas de vidrio (glassmorphism):
// el fondo de la página lleva manchas de color difuminadas y los paneles son vidrio blanco translúcido,
// así que el color de cada panel sale de lo que tiene detrás, nunca de un tinte propio.
// Cada quien elige su tema con el botón de paleta (components/theme-picker.tsx); se guarda en el navegador.
import { Fragment, createContext, createElement, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { Platform, type TextStyle, type ViewStyle } from "react-native";

export type ThemeId = "holo" | "ember" | "ocean" | "bloom" | "sunset" | "emerald" | "liquid";

const web = Platform.OS === "web";

export const HOLO_GRADIENT = "linear-gradient(120deg, #6EF2E0 0%, #B39DFF 38%, #FF8FD0 68%, #FFD27A 100%)";

const holo = {
  id: "holo" as ThemeId,
  name: "Holo",
  /** true: tema claro (texto oscuro). */
  light: false,
  /** true: tema de vidrio (paneles translúcidos sobre manchas de color). */
  glass: false,
  /** Color sólido de la página (fondo del navegador y de la app en celular). */
  base: "#0A0812",
  bg: "#0A0812",
  card: "#14111F",
  raised: "#1C1830",
  text: "#F4F1FF",
  muted: "#9D96B9",
  border: "#2A2541",
  /** Borde de paneles destacados (precio, portada, resumen del portafolio). */
  borderStrong: "#3A3160",
  accent: "#B39DFF",
  accentText: "#120D24",
  accentSoft: "rgba(179, 157, 255, 0.14)",
  /** Relleno de una carta seleccionada. */
  accentSelected: "rgba(179, 157, 255, 0.2)",
  gold: "#FFD27A",
  up: "#4BE3A4",
  down: "#FF6F8E",
  /** Fondo de pantallas: en web es transparente para dejar ver el fondo de la página. */
  screen: web ? "transparent" : "#0A0812",
  /** Menú de arriba y barra de abajo (con desenfoque en la web). */
  nav: "rgba(20, 17, 31, 0.78)",
  navSolid: "rgba(20, 17, 31, 0.94)",
  /** Ventanas, menús desplegables y avisos que quedan encima de otras cosas: casi opacos y con desenfoque. */
  sheet: "#14111F",
  /** Degradado de botones principales, logo y detalles. */
  gradient: HOLO_GRADIENT,
  /** Degradado del texto con brillo (logo): siempre legible sobre el fondo del tema. */
  textGradient: HOLO_GRADIENT,
  /** Brillo de las cartas al pasar el mouse. */
  glow: "rgba(179,157,255,0.28)",
  /** Manchas de color del fondo de la página (web). */
  blobs: ["rgba(179,157,255,0.16)", "rgba(110,242,224,0.08)", "transparent"] as [string, string, string],
  /** Muestra para el selector de temas. */
  swatch: ["#6EF2E0", "#B39DFF", "#FF8FD0"] as [string, string, string],
  /** Tipografía de títulos, precios y números (Space Grotesk, licencia OFL). */
  display: "SpaceGrotesk_700Bold",
};

export type Theme = typeof holo;

/**
 * Tema de vidrio oscuro con las paletas del estilo glassmorphism. El vidrio siempre es blanco con poca
 * opacidad (Frosted: 0.08, borde 0.12); el ánimo lo dan las manchas del fondo.
 */
function darkGlass(o: {
  id: ThemeId; name: string; base: string; blobs: [string, string, string]; accent: string; accentText?: string;
  text: string; muted: string; sheet: string;
}): Theme {
  const [b1, b2, b3] = o.blobs;
  return {
    ...holo,
    id: o.id,
    name: o.name,
    glass: true,
    base: o.base,
    bg: o.base,
    card: "rgba(255, 255, 255, 0.08)",
    raised: "rgba(255, 255, 255, 0.13)",
    text: o.text,
    muted: o.muted,
    border: "rgba(255, 255, 255, 0.12)",
    borderStrong: "rgba(255, 255, 255, 0.22)",
    accent: o.accent,
    accentText: o.accentText ?? "#0B0806",
    accentSoft: "rgba(255, 255, 255, 0.10)",
    accentSelected: "rgba(255, 255, 255, 0.16)",
    screen: web ? "transparent" : o.base,
    nav: "rgba(255, 255, 255, 0.06)",
    navSolid: o.sheet,
    sheet: o.sheet,
    gradient: `linear-gradient(120deg, ${b1} 0%, ${b2} 55%, ${b3} 100%)`,
    textGradient: `linear-gradient(120deg, ${o.accent} 0%, ${b1} 45%, ${o.text} 110%)`,
    glow: "rgba(0,0,0,0.45)",
    blobs: o.blobs,
    swatch: o.blobs,
  };
}

const THEMES: Record<ThemeId, Theme> = {
  holo,
  ember: darkGlass({
    id: "ember", name: "Ember & Slate", base: "#100d0a", blobs: ["#f59e0b", "#c2410c", "#78350f"], accent: "#f59e0b",
    text: "rgba(255, 248, 240, 0.95)", muted: "rgba(255, 235, 210, 0.66)", sheet: "rgba(32, 26, 21, 0.94)",
  }),
  ocean: darkGlass({
    id: "ocean", name: "Ocean Frost", base: "#030d1a", blobs: ["#06b6d4", "#0ea5e9", "#6366f1"], accent: "#22d3ee",
    text: "rgba(240, 250, 255, 0.95)", muted: "rgba(200, 230, 245, 0.66)", sheet: "rgba(12, 28, 46, 0.94)",
  }),
  bloom: darkGlass({
    id: "bloom", name: "Soft Bloom", base: "#1a0e1c", blobs: ["#c084fc", "#f472b6", "#818cf8"], accent: "#d8b4fe",
    text: "rgba(253, 244, 255, 0.95)", muted: "rgba(240, 215, 245, 0.66)", sheet: "rgba(42, 26, 48, 0.94)",
  }),
  sunset: darkGlass({
    id: "sunset", name: "Warm Sunset", base: "#1a0a0a", blobs: ["#f97316", "#ec4899", "#f59e0b"], accent: "#fb923c",
    text: "rgba(255, 245, 240, 0.95)", muted: "rgba(255, 220, 210, 0.66)", sheet: "rgba(44, 22, 24, 0.94)",
  }),
  emerald: darkGlass({
    id: "emerald", name: "Emerald Mist", base: "#051a0a", blobs: ["#10b981", "#d4af37", "#065f46"], accent: "#34d399",
    text: "rgba(240, 255, 245, 0.95)", muted: "rgba(205, 235, 215, 0.66)", sheet: "rgba(14, 38, 24, 0.94)",
  }),
  liquid: {
    ...holo,
    id: "liquid",
    name: "Liquid Glass",
    light: true,
    glass: true,
    base: "#f0ebe3",
    bg: "#fbf9f5",
    card: "rgba(255, 255, 255, 0.45)",
    raised: "rgba(255, 255, 255, 0.62)",
    text: "rgba(20, 16, 12, 0.92)",
    muted: "rgba(20, 16, 12, 0.62)",
    border: "rgba(20, 16, 12, 0.10)",
    borderStrong: "rgba(255, 255, 255, 0.75)",
    accent: "#6d4fd8",
    accentText: "#ffffff",
    accentSoft: "rgba(109, 79, 216, 0.12)",
    accentSelected: "rgba(109, 79, 216, 0.16)",
    gold: "#a86b00",
    up: "#0f8a5f",
    down: "#d1335e",
    screen: web ? "transparent" : "#f0ebe3",
    nav: "rgba(255, 255, 255, 0.45)",
    navSolid: "rgba(250, 247, 242, 0.92)",
    sheet: "rgba(250, 247, 242, 0.95)",
    gradient: "linear-gradient(120deg, #8b6cf6 0%, #2fb7a6 55%, #f08a3c 100%)",
    textGradient: "linear-gradient(120deg, #6d4fd8 0%, #1f9488 60%, #d06a1c 100%)",
    glow: "rgba(20,16,12,0.22)",
    blobs: ["#a78bfa", "#5eead4", "#fb923c"],
    swatch: ["#a78bfa", "#5eead4", "#fb923c"],
  },
};

export const THEME_LIST: Theme[] = [THEMES.holo, THEMES.ember, THEMES.ocean, THEMES.bloom, THEMES.sunset, THEMES.emerald, THEMES.liquid];

const KEY = "micolector.theme";

function readSaved(): ThemeId | null {
  if (!web) return null;
  try {
    const v = globalThis.localStorage?.getItem(KEY);
    return v && v in THEMES ? (v as ThemeId) : null;
  } catch {
    return null;
  }
}

/** Tema actual, para holoFill()/holoText(), que se llaman sin el tema en la mano. Lo fija ThemeProvider. */
let current: Theme = holo;

const Ctx = createContext<{ theme: Theme; setTheme: (id: ThemeId) => void }>({ theme: holo, setTheme: () => {} });

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [id, setId] = useState<ThemeId>(() => readSaved() ?? "holo");
  const setTheme = useCallback((next: ThemeId) => {
    setId(next);
    if (web) {
      try {
        globalThis.localStorage?.setItem(KEY, next);
      } catch {
        // sin almacenamiento: solo dura esta visita
      }
    }
  }, []);
  const theme = THEMES[id];
  current = theme;
  const value = useMemo(() => ({ theme, setTheme }), [theme, setTheme]);
  // Al cambiar de tema se vuelve a montar todo: hay estilos guardados (menús, encabezados, holoFill) que no
  // se enteran solos del cambio. La página y la sesión se conservan; solo se reinician cosas como el scroll.
  return createElement(Ctx.Provider, { value }, createElement(Fragment, { key: id }, children));
}

export function useTheme(): Theme {
  return useContext(Ctx).theme;
}

export function useThemeChoice() {
  return useContext(Ctx);
}

/**
 * Fondo de botones principales. Holo: degradado foil. Vidrio: botón sólido del color de acento
 * (en el estilo de vidrio el botón principal es sólido, no de vidrio).
 */
export function holoFill(): ViewStyle {
  const t = current;
  if (t.glass) return { backgroundColor: t.accent };
  return (web
    ? { backgroundColor: t.accent, backgroundImage: t.gradient }
    : { backgroundColor: t.accent, experimental_backgroundImage: t.gradient }) as ViewStyle;
}

/** Texto con el degradado del tema (solo web; en celular queda del color de acento). */
export function holoText(): TextStyle {
  const t = current;
  return (web
    ? { color: "transparent", backgroundImage: t.textGradient, backgroundClip: "text" }
    : { color: t.accent }) as TextStyle;
}

/** Ventanas y menús que quedan encima del contenido: casi opacos y, en la web, con desenfoque de vidrio. */
export function sheetStyle(t: Theme): ViewStyle {
  return (web
    ? { backgroundColor: t.sheet, backdropFilter: "blur(28px) saturate(180%)" }
    : { backgroundColor: t.sheet }) as ViewStyle;
}

/** Ancho máximo de las páginas en pantallas grandes (menú, Explorar, Buscar, sets y Portafolio). */
export const PAGE_MAX = 1400;
