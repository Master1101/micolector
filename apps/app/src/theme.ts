// Tema "Holo": un solo tema oscuro con acentos holográficos, como el brillo de una carta foil.
// Tinta violeta casi negra de fondo, lavanda como color principal y un degradado foil
// (aqua, lavanda, rosa, ámbar) solo para lo más importante: logo, botones principales y el índice.
import { Platform, type TextStyle, type ViewStyle } from "react-native";

const holo = {
  bg: "#0A0812",
  card: "#14111F",
  raised: "#1C1830",
  text: "#F4F1FF",
  muted: "#9D96B9",
  border: "#2A2541",
  accent: "#B39DFF",
  accentText: "#120D24",
  accentSoft: "rgba(179, 157, 255, 0.14)",
  gold: "#FFD27A",
  up: "#4BE3A4",
  down: "#FF6F8E",
  /** Fondo de pantallas: en web es transparente para dejar ver el brillo del fondo de la página. */
  screen: Platform.OS === "web" ? "transparent" : "#0A0812",
  /** Tipografía de títulos, precios y números (Space Grotesk, licencia OFL). */
  display: "SpaceGrotesk_700Bold",
};

export type Theme = typeof holo;

/** El sitio tiene una sola identidad: el tema Holo en web, Android e iOS. */
export function useTheme(): Theme {
  return holo;
}

export const HOLO_GRADIENT = "linear-gradient(120deg, #6EF2E0 0%, #B39DFF 38%, #FF8FD0 68%, #FFD27A 100%)";

/** Fondo foil para botones principales y detalles. En celular usa el degradado nativo de React Native. */
export function holoFill(): ViewStyle {
  return (Platform.OS === "web"
    ? { backgroundColor: holo.accent, backgroundImage: HOLO_GRADIENT }
    : { backgroundColor: holo.accent, experimental_backgroundImage: HOLO_GRADIENT }) as ViewStyle;
}

/** Texto con brillo foil (solo web; en celular queda en lavanda). */
export function holoText(): TextStyle {
  return (Platform.OS === "web"
    ? { color: "transparent", backgroundImage: HOLO_GRADIENT, backgroundClip: "text" }
    : { color: holo.accent }) as TextStyle;
}

/** Ancho máximo de las páginas en pantallas grandes (menú, Explorar, Buscar, sets y Portafolio). */
export const PAGE_MAX = 1400;
