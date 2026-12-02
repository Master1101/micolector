import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { CardImage } from "@/components/card-image";
import { ChangeBadge } from "@/components/chip";
import { Stack, useLocalSearchParams } from "expo-router";
import { api, money, type Card, type HistoryPoint } from "@/lib/api";
import { useTheme, type Theme } from "@/theme";

export default function CardScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTheme();
  const s = useMemo(() => styles(t), [t]);
  const [card, setCard] = useState<Card | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setCard(null);
    api.card(Number(id)).then(setCard).catch(() => setError("No se pudo cargar la carta."));
  }, [id]);

  if (error) return <Text style={[s.muted, { padding: 24 }]}>{error}</Text>;
  if (!card) return <ActivityIndicator style={{ marginTop: 32 }} color={t.accent} />;

  const main = card.prices.find((p) => p.market !== null) ?? card.prices[0];
  const updated = main?.updated_at ? new Date(main.updated_at).toLocaleDateString("es-MX", { dateStyle: "medium" }) : null;

  return (
    <ScrollView contentContainerStyle={s.page}>
      <Stack.Screen options={{ title: card.name }} />
      <View style={s.top}>
        <CardImage url={card.image_url} style={s.image} large />
        <View style={s.info}>
          <Text style={s.title}>{card.name}</Text>
          <Text style={s.muted}>{card.game_name}</Text>
          <Text style={s.muted}>
            {card.set_name}{card.number ? ` · #${card.number}` : ""}{card.rarity ? ` · ${card.rarity}` : ""}
          </Text>

          <View style={s.priceBox}>
            <Text style={s.label}>Precio actual: TCGplayer</Text>
            <Text style={s.bigPrice}>{money(main?.market)}</Text>
            {main && main.sub_type !== "Normal" && <Text style={s.muted}>{main.sub_type}</Text>}
            {main?.change_pct != null && main.market_prev != null && (
              <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
                <ChangeBadge t={t} value={main.change_pct} />
                <Text style={s.small}>vs. semana pasada ({money(main.market_prev)})</Text>
              </View>
            )}
          </View>
          <View style={s.priceBox}>
            <Text style={s.label}>Promedio última venta: eBay</Text>
            <Text style={s.muted}>Próximamente</Text>
          </View>
          {updated && <Text style={s.small}>Actualizado: {updated} · precios en USD</Text>}
        </View>
      </View>

      {card.prices.length > 0 && (
        <View style={s.section}>
          <Text style={s.h2}>Precios por variante</Text>
          <View style={[s.tr, s.th]}>
            <Text style={[s.td, s.tdName, s.thText]}>Variante</Text>
            <Text style={[s.td, s.thText]}>Mercado</Text>
            <Text style={[s.td, s.thText]}>Bajo</Text>
            <Text style={[s.td, s.thText]}>Medio</Text>
            <Text style={[s.td, s.thText]}>Alto</Text>
          </View>
          {card.prices.map((p) => (
            <View key={p.sub_type + p.source} style={s.tr}>
              <Text style={[s.td, s.tdName]}>{p.sub_type}</Text>
              <Text style={[s.td, { fontWeight: "700" }]}>{money(p.market)}</Text>
              <Text style={s.td}>{money(p.low)}</Text>
              <Text style={s.td}>{money(p.mid)}</Text>
              <Text style={s.td}>{money(p.high)}</Text>
            </View>
          ))}
        </View>
      )}

      <History t={t} history={card.history} subType={main?.sub_type} />

      {card.tcgplayer_url && (
        <Pressable onPress={() => Linking.openURL(card.tcgplayer_url!)} style={s.link}>
          <Text style={{ color: t.accent }}>Ver en TCGplayer ↗</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

/** Historial semanal en barras simples (sin librerías de gráficas por ahora). */
function History({ t, history, subType }: { t: Theme; history: HistoryPoint[]; subType?: string }) {
  const points = history.filter((h) => h.sub_type === subType && h.market !== null);
  const s = styles(t);
  if (points.length === 0) return null;
  const max = Math.max(...points.map((p) => p.market!));
  const first = points[0].market!;
  const last = points[points.length - 1].market!;
  const change = first ? ((last - first) / first) * 100 : 0;
  return (
    <View style={s.section}>
      <Text style={s.h2}>Historial semanal ({subType})</Text>
      {points.length < 2 ? (
        <Text style={s.muted}>Aún hay una sola semana de datos. La gráfica se llena con cada actualización semanal.</Text>
      ) : (
        <>
          <Text style={{ color: change >= 0 ? t.up : t.down, fontWeight: "600" }}>
            {change >= 0 ? "▲" : "▼"} {Math.abs(change).toFixed(1)}% en {points.length} semanas
          </Text>
          <View style={s.chart}>
            {points.map((p) => (
              <View key={p.week} style={{ flex: 1, height: `${Math.max(4, (p.market! / max) * 100)}%`, backgroundColor: t.accent, borderRadius: 2 }} />
            ))}
          </View>
        </>
      )}
    </View>
  );
}

const styles = (t: Theme) =>
  StyleSheet.create({
    page: { padding: 16, gap: 16, maxWidth: 900, width: "100%", alignSelf: "center" },
    top: { flexDirection: "row", flexWrap: "wrap", gap: 20 },
    image: { width: 260, height: 362, maxWidth: "100%", borderRadius: 10 },
    info: { flex: 1, minWidth: 260, gap: 6 },
    title: { color: t.text, fontSize: 24, fontWeight: "700" },
    muted: { color: t.muted, fontSize: 14 },
    small: { color: t.muted, fontSize: 12 },
    label: { color: t.muted, fontSize: 13 },
    priceBox: { backgroundColor: t.card, borderColor: t.border, borderWidth: 1, borderRadius: 12, padding: 14, gap: 2 },
    bigPrice: { color: t.text, fontSize: 30, fontWeight: "800" },
    section: { backgroundColor: t.card, borderColor: t.border, borderWidth: 1, borderRadius: 12, padding: 14, gap: 8 },
    h2: { color: t.text, fontSize: 17, fontWeight: "700" },
    tr: { flexDirection: "row", paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.border },
    th: { borderBottomWidth: 1 },
    thText: { color: t.muted, fontWeight: "600" },
    td: { flex: 1, color: t.text, fontSize: 14 },
    tdName: { flex: 1.6 },
    chart: { flexDirection: "row", alignItems: "flex-end", gap: 3, height: 120 },
    link: { alignSelf: "flex-start", paddingVertical: 8 },
  });
