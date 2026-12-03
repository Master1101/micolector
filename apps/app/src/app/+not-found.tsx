// Página que no existe (link viejo o mal escrito): mensaje claro y caminos de regreso.
import { Text, View } from "react-native";
import { Link, Stack } from "expo-router";
import Head from "expo-router/head";
import { holoFill, useTheme } from "@/theme";
import { usePageTitle } from "@/lib/page-title";

export default function NotFound() {
  usePageTitle("Página no encontrada");
  const t = useTheme();
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 14 }}>
      <Stack.Screen options={{ title: "No encontrada" }} />
      <Head><meta name="robots" content="noindex" /></Head>
      <View style={{ width: 64, height: 88, borderRadius: 10, transform: [{ rotate: "-10deg" }], ...holoFill(), opacity: 0.85 }} />
      <Text style={{ color: t.text, fontFamily: t.display, fontSize: 26, fontWeight: "700", textAlign: "center" }}>Esta página no existe</Text>
      <Text style={{ color: t.muted, fontSize: 15, textAlign: "center", maxWidth: 420 }}>
        Puede que el link esté mal escrito o que la carta ya no esté. Busca de nuevo o vuelve al inicio.
      </Text>
      <View style={{ flexDirection: "row", gap: 18, flexWrap: "wrap", justifyContent: "center" }}>
        <Link href="/" style={{ color: t.accent, fontWeight: "700", fontSize: 15 }}>Ir a Explorar</Link>
        <Link href="/buscar" style={{ color: t.accent, fontWeight: "700", fontSize: 15 }}>Buscar cartas</Link>
        <Link href="/ayuda" style={{ color: t.accent, fontWeight: "700", fontSize: 15 }}>Ayuda</Link>
      </View>
    </View>
  );
}
