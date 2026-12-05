// Botón izquierdo del encabezado en la web de celular. Si alguien abre una carta, un set o Ayuda desde un
// link compartido no hay historial y antes no salía ningún botón: quedaba atorado sin pestañas.
// Con historial es "‹" (regresar); sin historial es "‹ Inicio" (a la portada).
import { Pressable, Text } from "react-native";
import { router } from "expo-router";
import { tr } from "@/lib/i18n";

export function HeaderBack({ canGoBack, tintColor }: { canGoBack?: boolean; tintColor?: unknown }) {
  return (
    <Pressable
      onPress={() => (canGoBack && router.canGoBack() ? router.back() : router.replace("/"))}
      accessibilityRole="button"
      accessibilityLabel={canGoBack ? tr("Regresar") : tr("Ir al inicio")}
      hitSlop={10}
      style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 6 }}
    >
      <Text style={{ color: tintColor as string, fontSize: 26, lineHeight: 26, marginTop: -3 }}>‹</Text>
      {!canGoBack && <Text style={{ color: tintColor as string, fontSize: 15, fontWeight: "600", marginLeft: 4 }}>{tr("Inicio")}</Text>}
    </Pressable>
  );
}
