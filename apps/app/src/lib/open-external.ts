import { Linking, Platform } from "react-native";

// En el navegador del celular, abrir en pestaña nueva deja una pestaña blanca
// ("Sin título") cuando iOS/Android pasa el enlace a la app de eBay. Ahí abrimos
// en la misma pestaña: si la app de eBay toma el enlace, nuestra página se queda;
// si no, el botón Atrás regresa. En escritorio seguimos con pestaña nueva.
function isMobileWeb(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  if (/iPhone|iPad|iPod|Android|Mobile/i.test(ua)) return true;
  // iPadOS se presenta como Mac pero tiene pantalla táctil.
  return /Macintosh/.test(ua) && (navigator.maxTouchPoints ?? 0) > 1;
}

export function openExternal(url: string): void {
  if (Platform.OS === "web" && typeof window !== "undefined" && isMobileWeb()) {
    window.location.assign(url);
    return;
  }
  Linking.openURL(url);
}
