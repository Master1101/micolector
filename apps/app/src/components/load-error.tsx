// Pantalla cuando una carta o un set no carga: dice si no existe o si falló la conexión, con Reintentar y caminos de regreso.
import { Pressable, Text, View } from "react-native";
import { Link, Stack } from "expo-router";
import { ApiError } from "@/lib/api";
import type { Theme } from "@/theme";

export function LoadError({ t, error, what, onRetry }: { t: Theme; error: unknown; what: "carta" | "set"; onRetry: () => void }) {
  const missing = error instanceof ApiError && (error.status === 404 || error.status === 400);
  const title = missing ? (what === "set" ? "Este set no existe" : "Esta carta no existe") : `No se pudo cargar ${what === "set" ? "el set" : "la carta"}`;
  return (
    <View style={{ alignItems: "center", padding: 32, gap: 12 }}>
      <Stack.Screen options={{ title: missing ? "No encontrada" : "Sin conexión" }} />
      <Text style={{ color: t.text, fontFamily: t.display, fontSize: 22, fontWeight: "700", textAlign: "center" }}>{title}</Text>
      <Text style={{ color: t.muted, fontSize: 15, textAlign: "center", maxWidth: 420 }}>
        {missing
          ? `Puede que el link esté mal escrito o que ${what === "set" ? "el set" : "la carta"} ya no esté en nuestra lista.`
          : "Revisa tu internet e intenta de nuevo en un momento."}
      </Text>
      {!missing && (
        <Pressable onPress={onRetry} accessibilityRole="button"
          style={{ backgroundColor: t.accent, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 10 }}>
          <Text style={{ color: t.accentText, fontWeight: "700" }}>Reintentar</Text>
        </Pressable>
      )}
      <View style={{ flexDirection: "row", gap: 18, flexWrap: "wrap", justifyContent: "center" }}>
        <Link href="/" style={{ color: t.accent, fontWeight: "700", fontSize: 15 }}>Ir a Explorar</Link>
        <Link href="/buscar" style={{ color: t.accent, fontWeight: "700", fontSize: 15 }}>Buscar cartas</Link>
      </View>
    </View>
  );
}
