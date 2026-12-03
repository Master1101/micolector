// Título de la pestaña del navegador por página ("Charizard · Base Set · MiColector"). Antes todas decían
// lo mismo y no se distinguían en pestañas ni en el historial. Solo web; se aplica cada vez que la pantalla
// queda enfrente (las pestañas de abajo siguen montadas al cambiar de sección).
import { useCallback } from "react";
import { Platform } from "react-native";
import { useFocusEffect } from "expo-router";

export const DEFAULT_TITLE = "MiColector · Precios de cartas TCG";

export function usePageTitle(title?: string | null) {
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== "web" || typeof document === "undefined") return;
      document.title = title ? `${title} · MiColector` : DEFAULT_TITLE;
    }, [title]),
  );
}
