// Planes: Gratis y Coleccionista ($99 al mes o $990 al año). El cobro se conecta cuando haya cuenta de pagos.
import { useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { Link, Stack } from "expo-router";
import { LegalLinks } from "@/components/legal-page";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useTheme, type Theme } from "@/theme";
import { usePageTitle } from "@/lib/page-title";
import { tr } from "@/lib/i18n";

const PLANS = [
  {
    id: "free", name: tr("Gratis"), price: "$0", period: tr("para siempre"),
    features: [
      tr("Precios semanales de todos los juegos"),
      tr("Portafolio sin límite de cartas"),
      tr("Avance por set y descarga en CSV"),
      tr("Escaneo de cartas y agregar en lote"),
      tr("1 alerta de precio"),
    ],
  },
  {
    id: "pro", name: tr("Coleccionista"), price: tr("$99 MXN"), period: tr("al mes, IVA incluido · o $990 al año (2 meses gratis)"),
    features: [
      tr("Todo lo del plan Gratis"),
      tr("10 alertas de precio"),
      tr("Gráficas de 6 y 12 meses en Explorar"),
      tr("Pagas con tarjeta, OXXO o SPEI"),
      tr("Cancelas cuando quieras"),
    ],
  },
] as const;

export default function Planes() {
  usePageTitle(tr("Planes"));
  const t = useTheme();
  const { user } = useAuth();
  const [plan, setPlan] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return setPlan(null);
    api.alerts().then((a) => setPlan(a.plan)).catch(() => setPlan(null));
  }, [user]);

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 16, maxWidth: 860, width: "100%", alignSelf: "center" }}>
      <Stack.Screen options={{ title: tr("Planes") }} />
      <View style={{ gap: 4 }}>
        <Text style={{ color: t.text, fontFamily: t.display, fontSize: 26, fontWeight: "700" }}>{tr("Planes")}</Text>
        <Text style={{ color: t.muted, fontSize: 15 }}>{tr("Consultar precios y llevar tu colección es gratis. El plan Coleccionista suma más alertas.")}</Text>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        {PLANS.map((p) => <PlanCard key={p.id} t={t} plan={p} current={plan === p.id} />)}
      </View>
      <Text style={{ color: t.muted, fontSize: 13 }}>
        {user ? "" : <><Link href="/portafolio" style={{ color: t.accent, textDecorationLine: "underline" }}>{tr("Crea tu cuenta gratis")}</Link> {tr("para guardar tu colección.")}</>}
      </Text>
      <LegalLinks />
    </ScrollView>
  );
}

function PlanCard({ t, plan, current }: { t: Theme; plan: (typeof PLANS)[number]; current: boolean }) {
  const pro = plan.id === "pro";
  return (
    <View style={{
      flexGrow: 1, flexBasis: 300, backgroundColor: t.card, borderRadius: 16, padding: 18, gap: 10,
      borderWidth: pro ? 2 : 1, borderColor: pro ? t.accent : t.border,
    }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Text style={{ color: t.text, fontFamily: t.display, fontSize: 18, fontWeight: "800", flex: 1 }}>{plan.name}</Text>
        {current && <Text style={{ color: t.up, fontSize: 12, fontWeight: "700" }}>{tr("TU PLAN")}</Text>}
      </View>
      <View>
        <Text style={{ color: t.text, fontFamily: t.display, fontSize: 30, fontWeight: "700" }}>{plan.price}</Text>
        <Text style={{ color: t.muted, fontSize: 13 }}>{plan.period}</Text>
      </View>
      {plan.features.map((f) => (
        <Text key={f} style={{ color: t.text, fontSize: 14 }}><Text style={{ color: t.up }}>✓ </Text>{f}</Text>
      ))}
      {pro && !current && (
        <View style={{ backgroundColor: t.bg, borderRadius: 10, padding: 12, alignItems: "center", borderWidth: 1, borderColor: t.border }}>
          <Text style={{ color: t.muted, fontWeight: "700" }}>{tr("Muy pronto")}</Text>
        </View>
      )}
    </View>
  );
}
