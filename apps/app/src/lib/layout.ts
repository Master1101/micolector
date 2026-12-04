// Ancho real del contenido. En la web, useWindowDimensions da el ancho de la ventana CON la barra de
// desplazamiento; si las cuadrículas se calculan con ese número, la última tarjeta ya no cabe y la fila
// se rompe (en una ventana angosta salía una sola columna con medio espacio vacío a la derecha).
import { Platform, useWindowDimensions } from "react-native";

/** Ancho desde el que la web usa el menú de arriba; abajo de eso, barra inferior y sin barras de desplazamiento. */
export const NAV_WIDE = 820;

const cache = new Map<string, number>();

/** Ancho de la barra de desplazamiento de las listas (0 en celular, donde se oculta o flota). */
function scrollbarWidth(narrow: boolean) {
  if (Platform.OS !== "web" || typeof document === "undefined" || !document.body) return 0;
  // En pantallas angostas el CSS de _layout.tsx oculta las barras: no ocupan espacio.
  if (narrow) return 0;
  const key = "wide";
  if (cache.has(key)) return cache.get(key)!;
  const probe = document.createElement("div");
  probe.style.cssText = "position:absolute;top:-999px;width:100px;height:100px;overflow:scroll;visibility:hidden";
  document.body.appendChild(probe);
  const w = probe.offsetWidth - probe.clientWidth;
  probe.remove();
  cache.set(key, w);
  return w;
}

/** Ancho útil de la pantalla para calcular columnas (ventana menos la barra de desplazamiento). */
export function useContentWidth() {
  const { width } = useWindowDimensions();
  return width - scrollbarWidth(width < NAV_WIDE);
}
