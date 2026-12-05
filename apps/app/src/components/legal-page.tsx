// Página de texto legal sencilla: título, fecha y secciones.
import { ScrollView, Text, View } from "react-native";
import { Link, Stack } from "expo-router";
import { useTheme } from "@/theme";
import { BRAND } from "@/lib/brand";
import { getLang, tr } from "@/lib/i18n";

export function LegalPage({ title, updated, sections }: { title: string; updated: string; sections: { h: string; p: string[] }[] }) {
  const t = useTheme();
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 14, maxWidth: 760, width: "100%", alignSelf: "center" }}>
      <Stack.Screen options={{ title }} />
      <Text style={{ color: t.text, fontFamily: t.display, fontSize: 26, fontWeight: "700" }}>{title}</Text>
      <Text style={{ color: t.muted, fontSize: 13 }}>{tr("Última actualización: {updated}", { updated })}</Text>
      {getLang() === "en" && <Text style={{ color: t.muted, fontSize: 13, fontStyle: "italic" }}>{tr("Esta es una traducción de cortesía; si hay diferencias, vale la versión en español.")}</Text>}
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
      <Link href="/planes" style={style}>{tr("Planes")}</Link>
      <Link href="/ayuda" style={style}>{tr("Ayuda")}</Link>
      <Link href="/privacidad" style={style}>{tr("Aviso de privacidad")}</Link>
      <Link href="/terminos" style={style}>{tr("Términos de uso")}</Link>
      <Text style={{ color: t.muted, fontSize: 12 }}>© {new Date().getFullYear()} {BRAND.name}</Text>
    </View>
  );
}
