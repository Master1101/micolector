// Alertas: tus alertas de precio (las cumplidas primero) y los avisos en este dispositivo.
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { Link, Stack } from "expo-router";
import { Section } from "@/components/form";
import { NotifySettings } from "@/components/notify-settings";
import { AlertsList } from "@/components/price-alerts";
import { useAuth } from "@/lib/auth";
import { usePageTitle } from "@/lib/page-title";
import { tr } from "@/lib/i18n";
import { useTheme } from "@/theme";

export default function Alertas() {
  usePageTitle(tr("Alertas"));
  const t = useTheme();
  const { user, ready } = useAuth();

  if (!ready) return <ActivityIndicator style={{ marginTop: 32 }} color={t.accent} />;
  if (!user) {
    return (
      <View style={{ padding: 24, alignItems: "center", gap: 10 }}>
        <Stack.Screen options={{ title: tr("Alertas") }} />
        <Text style={{ color: t.text, fontSize: 16, textAlign: "center" }}>{tr("Inicia sesión para crear alertas de precio y recibir avisos.")}</Text>
        <Link href="/portafolio?modo=entrar" style={{ color: t.accent, fontWeight: "700" }}>{tr("Entrar")}</Link>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 96, gap: 16, width: "100%", maxWidth: 720, alignSelf: "center" }}>
      <Stack.Screen options={{ title: tr("Alertas") }} />
      <AlertsList t={t} onPage />
      <Section t={t} title={tr("Avisos en este dispositivo")} desc={tr("Cuando una alerta se cumple te avisamos con una notificación. Prende los avisos en cada computadora o celular donde los quieras.")}>
        <NotifySettings t={t} />
      </Section>
      <Text style={{ color: t.muted, fontSize: 13, lineHeight: 19 }}>
        {tr("Los precios se actualizan cada semana y algunos durante la semana; revisamos tus alertas todos los días.")}
      </Text>
    </ScrollView>
  );
}
