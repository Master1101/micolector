// Página de texto legal sencilla: título, fecha y secciones.
import { ScrollView, Text, View } from "react-native";
import { Link, Stack } from "expo-router";
import { useTheme } from "@/theme";
import { BRAND } from "@/lib/brand";

export function LegalPage({ title, updated, sections }: { title: string; updated: string; sections: { h: string; p: string[] }[] }) {
  const t = useTheme();
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 14, maxWidth: 760, width: "100%", alignSelf: "center" }}>
      <Stack.Screen options={{ title }} />
      <Text style={{ color: t.text, fontFamily: t.display, fontSize: 26, fontWeight: "700" }}>{title}</Text>
      <Text style={{ color: t.muted, fontSize: 13 }}>Última actualización: {updated}</Text>
      {sections.map((s) => (
        <View key={s.h} style={{ gap: 6 }}>
          <Text style={{ color: t.text, fontFamily: t.display, fontSize: 17, fontWeight: "700" }}>{s.h}</Text>
          {s.p.map((p, i) => <Text key={i} style={{ color: t.text, fontSize: 15, lineHeight: 22 }}>{p}</Text>)}
        </View>
      ))}
    </ScrollView>
  );
}

/** Pie con links legales (Explorar y menú de cuenta). */
export function LegalLinks({ center }: { center?: boolean }) {
  const t = useTheme();
  const style = { color: t.muted, fontSize: 12, textDecorationLine: "underline" } as const;
  return (
    <View style={{ flexDirection: "row", gap: 14, justifyContent: center ? "center" : "flex-start", flexWrap: "wrap" }}>
      <Link href="/planes" style={style}>Planes</Link>
      <Link href="/ayuda" style={style}>Ayuda</Link>
      <Link href="/privacidad" style={style}>Aviso de privacidad</Link>
      <Link href="/terminos" style={style}>Términos de uso</Link>
      <Text style={{ color: t.muted, fontSize: 12 }}>© {new Date().getFullYear()} {BRAND.name}</Text>
    </View>
  );
}
