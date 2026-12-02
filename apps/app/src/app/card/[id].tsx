import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { CardImage } from "@/components/card-image";
import { AreaChart, weekLabel } from "@/components/charts";
import { ChangeBadge, Chip } from "@/components/chip";
import { Stack, useLocalSearchParams } from "expo-router";
import { api, pct, type Card, type HistoryPoint } from "@/lib/api";
import { useCurrency, useMoney } from "@/lib/currency";
import { useTheme, type Theme } from "@/theme";

export default function CardScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTheme();
  const s = useMemo(() => styles(t), [t]);
  const money = useMoney();
  const { currency, rate } = useCurrency();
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
          {updated && <Text style={s.small}>Actualizado: {updated} · precio de mercado en USD{currency === "MXN" && rate ? `, convertido a $${rate.toFixed(2)} MXN por dólar` : ""}</Text>}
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

      <History t={t} card={card} subType={main?.sub_type} />

      {card.tcgplayer_url && (
        <Pressable onPress={() => Linking.openURL(card.tcgplayer_url!)} style={s.link}>
          <Text style={{ color: t.accent }}>Ver en TCGplayer ↗</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

/** Historial semanal con gráfica de área, estadísticas de inversión y calculadora de rendimiento. */
function History({ t, card, subType }: { t: Theme; card: Card; subType?: string }) {
  const s = styles(t);
  const money = useMoney();
  const points = card.history.filter((h: HistoryPoint) => h.sub_type === subType && h.market !== null);
  if (points.length === 0) return null;
  const chart = points.map((p) => ({ label: weekLabel(p.week), value: p.market! }));
  const first = points[0].market!;
  const last = points.at(-1)!.market!;
  const change = first ? ((last - first) / first) * 100 : 0;
  const st = card.stats;
  return (
    <>
      <View style={s.section}>
        <Text style={s.h2}>Historial semanal ({subType})</Text>
        {points.length >= 2 && (
          <Text style={{ color: change >= 0 ? t.up : t.down, fontWeight: "600" }}>
            {change >= 0 ? "▲" : "▼"} {Math.abs(change).toFixed(1)}% en {points.length} semanas
          </Text>
        )}
        <AreaChart t={t} points={chart} height={180} format={(v) => money(v)} />
      </View>

      {st && (
        <View style={s.section}>
          <Text style={s.h2}>Indicadores de inversión</Text>
          <View style={s.stats}>
            <Stat t={t} label="Rendimiento 1 semana" value={pct(st.ret_1w)} tone={st.ret_1w} />
            <Stat t={t} label="Rendimiento 4 semanas" value={pct(st.ret_4w)} tone={st.ret_4w} />
            <Stat t={t} label="Rendimiento 8 semanas" value={pct(st.ret_8w)} tone={st.ret_8w} />
            <Stat t={t} label="Promedio 8 semanas" value={money(st.avg_8w)} />
            <Stat t={t} label="Precio vs. promedio" value={pct(st.vs_avg)} tone={st.vs_avg} />
            <Stat t={t} label="Volatilidad semanal" value={st.vol === null ? null : `${st.vol.toFixed(1)}% · ${volLabel(st.vol)}`} />
          </View>
          <Text style={s.small}>
            Volatilidad = cuánto se mueve el precio cada semana en promedio. Debajo de su promedio puede ser buena entrada si la carta es estable.
          </Text>
        </View>
      )}

      {points.length >= 2 && <RoiCalculator t={t} points={points.map((p) => ({ week: p.week, market: p.market! }))} />}
    </>
  );
}

function volLabel(v: number) {
  return v < 3 ? "baja" : v < 10 ? "media" : "alta";
}

function Stat({ t, label, value, tone }: { t: Theme; label: string; value: string | null; tone?: number | null }) {
  const color = tone === undefined || tone === null ? t.text : tone >= 0 ? t.up : t.down;
  return (
    <View style={{ minWidth: 150, flexGrow: 1, flexBasis: "30%", gap: 2 }}>
      <Text style={{ color: t.muted, fontSize: 12 }}>{label}</Text>
      <Text style={{ color, fontSize: 16, fontWeight: "700" }}>{value ?? "—"}</Text>
    </View>
  );
}

/** "Si hubieras invertido X hace N semanas": usa el historial real de la carta. */
function RoiCalculator({ t, points }: { t: Theme; points: { week: string; market: number }[] }) {
  const s = styles(t);
  const money = useMoney();
  const { currency, rate } = useCurrency();
  const local = currency === "MXN" && rate ? rate : 1;
  const [amount, setAmount] = useState(currency === "MXN" && rate ? "1000" : "100");
  const options = [1, 4, 8, points.length - 1].filter((w, i, a) => w > 0 && w < points.length && a.indexOf(w) === i);
  const [weeks, setWeeks] = useState(options.includes(4) ? 4 : options[0]);
  const invested = Number(amount.replace(/[^0-9.]/g, "")) || 0;
  const buy = points[points.length - 1 - weeks].market;
  const now = points.at(-1)!.market;
  const ret = buy ? (now - buy) / buy : 0;
  const finalLocal = invested * (1 + ret);
  return (
    <View style={s.section}>
      <Text style={s.h2}>Calculadora de rendimiento</Text>
      <Text style={s.small}>Si hubieras comprado esta carta hace…</Text>
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        {options.map((w) => (
          <Chip key={w} t={t} label={`${w} ${w === 1 ? "semana" : "semanas"}`} active={weeks === w} onPress={() => setWeeks(w)} />
        ))}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Text style={s.muted}>Invirtiendo</Text>
        <TextInput value={amount} onChangeText={setAmount} keyboardType="numeric" style={s.input} accessibilityLabel="Monto invertido" />
        <Text style={s.muted}>{currency === "MXN" && rate ? "MXN" : "USD"}</Text>
      </View>
      <Text style={s.muted}>
        Precio entonces {money(buy)} → hoy {money(now)}
      </Text>
      <Text style={{ color: t.text, fontSize: 15 }}>
        Hoy tendrías{" "}
        <Text style={{ fontWeight: "800", color: ret >= 0 ? t.up : t.down }}>{money(finalLocal / local)}</Text>
        {"  "}
        <Text style={{ color: ret >= 0 ? t.up : t.down, fontWeight: "600" }}>
          ({ret >= 0 ? "+" : "−"}{money(Math.abs(finalLocal - invested) / local)} · {pct(ret * 100)})
        </Text>
      </Text>
      <Text style={s.small}>Sin comisiones ni envío. Rendimientos pasados no garantizan resultados futuros.</Text>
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
    stats: { flexDirection: "row", flexWrap: "wrap", rowGap: 12, columnGap: 16 },
    input: { color: t.text, borderWidth: 1, borderColor: t.border, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, width: 110, fontSize: 15, backgroundColor: t.bg },
    link: { alignSelf: "flex-start", paddingVertical: 8 },
  });
