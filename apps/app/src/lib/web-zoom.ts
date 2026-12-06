// Pantallas anchas (web): todo el sitio se agranda en proporción para llenar la pantalla, en vez de dejar
// una columna angosta con mucho espacio vacío a los lados. Se hace con CSS zoom en <html>: letras, botones,
// cartas, espacios y márgenes crecen igual (1.13 en 1920, 1.36 en 2560; nada abajo de ~1700 px).
// - Dimensions (react-native-web) lee document.documentElement.clientWidth, que ya viene en px "con zoom",
//   así que useWindowDimensions/useContentWidth dan el ancho que de verdad cabe.
// - 100dvh no se ajusta solo al zoom: el alto de html/body/#root se divide entre --page-zoom (ver _layout.tsx).
// - Las coordenadas del mouse (clientX) vienen sin zoom en Chrome/Firefox: usa toLocalX() para convertirlas.
import { Platform } from "react-native";

/** Ancho de diseño: todo crece en proporción a este ancho... */
export const ZOOM_BASE = 1440;
/** ...pero 15% menos de lo que daría la proporción completa (Ogar, 6 dic: se veía gigante). */
export const ZOOM_SCALE = 0.85;
/** Tope de crecimiento (pantallas 2K/4K). */
export const ZOOM_MAX = 1.36;

let current = 1;

export function zoomFor(width: number) {
  const z = Math.min(ZOOM_MAX, (width / ZOOM_BASE) * ZOOM_SCALE);
  return z <= 1 ? 1 : Math.round(z * 100) / 100;
}

export function pageZoom() {
  return current;
}

function apply() {
  const z = zoomFor(window.innerWidth);
  if (z === current && document.documentElement.style.getPropertyValue("--page-zoom")) return false;
  current = z;
  const html = document.documentElement;
  html.style.setProperty("--page-zoom", String(z));
  // zoom en html (no en #root) para que también crezcan las ventanas (Modal), que se montan fuera de #root.
  (html.style as unknown as { zoom: string }).zoom = z === 1 ? "" : String(z);
  return true;
}

/** Se llama una vez al cargar, antes de pintar. */
export function installWebZoom() {
  if (Platform.OS !== "web" || typeof window === "undefined") return;
  apply();
  window.addEventListener("resize", () => {
    // react-native-web ya leyó el ancho con el zoom anterior: si cambió, se avisa otra vez para que lo relea.
    if (apply()) window.dispatchEvent(new Event("resize"));
  });
}

/** Posición X del mouse dentro de un elemento, en px de diseño (funciona con y sin zoom). */
export function toLocalX(el: Element | null | undefined, clientX: number): number | null {
  if (!el || !("offsetWidth" in el)) return null;
  const r = el.getBoundingClientRect();
  const w = (el as HTMLElement).offsetWidth;
  if (!r.width || !w) return null;
  return (clientX - r.left) * (w / r.width);
}

/** Convierte una distancia del mouse (clientX) a px de diseño de ese elemento. */
export function toLocalDelta(el: HTMLElement, dx: number) {
  const r = el.getBoundingClientRect().width;
  return r ? dx * (el.offsetWidth / r) : dx;
}
