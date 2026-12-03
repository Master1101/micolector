// Estados de accesibilidad que sí llegan al HTML. En la web, react-native-web ignora accessibilityState,
// así que los lectores de pantalla no sabían qué chip o pestaña estaba activa: aquí van como atributos aria-*.
import { Platform } from "react-native";

/** Botón de encendido/apagado (chips de filtro, modo de vista): aria-pressed en la web. */
export function pressed(on: boolean): object {
  return Platform.OS === "web" ? { "aria-pressed": on } : { accessibilityState: { selected: on } };
}
