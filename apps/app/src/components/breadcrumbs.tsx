// Migas de navegación: "‹ Volver · Explorar › Juego › Set › Carta". Cada parte es un link.
import { Pressable, Text, useWindowDimensions, View } from "react-native";
import { useRouter } from "expo-router";
import type { Theme } from "@/theme";

export function Breadcrumbs({ t, items }: { t: Theme; items: { label: string; href?: string }[] }) {
  const router = useRouter();
  const { width } = useWindowDimensions();
  // En pantallas angostas solo va el nivel de arriba (el set o el juego) junto a Volver, para que quepa en una línea.
  const narrow = width < 600;
  const shown = narrow ? items.slice(-2, -1) : items;
  // En celular el encabezado ya trae la flecha de regreso cuando hay a dónde volver: no se repite el botón.
  const showBack = !(narrow && router.canGoBack());
  return (
    <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
      {showBack && <Pressable
        onPress={() => (router.canGoBack() ? router.back() : router.push("/"))}
        style={{ borderWidth: 1, borderColor: t.border, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4, marginRight: 4, backgroundColor: t.card }}
        accessibilityLabel="Volver"
      >
        <Text style={{ color: t.text, fontSize: 13, fontWeight: "600" }}>‹ Volver</Text>
      </Pressable>}
      {shown.map((it, i) => (
        <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 }}>
          {i > 0 && <Text style={{ color: t.muted, fontSize: 13 }}>›</Text>}
          {it.href ? (
            <Pressable onPress={() => router.push(it.href as never)}>
              <Text style={{ color: t.accent, fontSize: 13 }} numberOfLines={1}>{it.label}</Text>
            </Pressable>
          ) : (
            <Text style={{ color: t.muted, fontSize: 13, flexShrink: 1 }} numberOfLines={1}>{it.label}</Text>
          )}
        </View>
      ))}
    </View>
  );
}
