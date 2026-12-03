// Explorar: termómetro del mercado y listas para invertir (subidas, bajadas, tendencias, ofertas, estables).
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { Link, useRouter } from "expo-router";
import { CardImage } from "@/components/card-image";
import { CardSearch } from "@/components/card-search";
import { CameraIcon, SearchIcon } from "@/components/icons";
import { LegalLinks } from "@/components/legal-page";
import { AreaChart, Sparkline, weekLabel } from "@/components/charts";
import { Chip } from "@/components/chip";
import { ChipRail } from "@/components/chip-rail";
import { api, pct, type Explore, type ExploreCard, type ExploreSet } from "@/lib/api";
import { useMoney } from "@/lib/currency";
import { useTheme, type Theme, holoFill } from "@/theme";

type CardList = "gainers" | "losers" | "momentum" | "dips" | "blue_chips" | "volatile" | "valuable";

const CARD_SECTIONS: { key: CardList; title: string; hint: string; metric: (c: ExploreCard) => number | null; metricLabel: string }[] = [
  { key: "gainers", title: "Más subieron", hint: "Mayor alza contra la semana pasada (cartas de $5 USD o más).", metric: (c) => c.ret_1w, metricLabel: "1 sem" },
  { key: "losers", title: "Más bajaron", hint: "Mayor caída contra la semana pasada. Puede ser oportunidad o señal de alerta.", metric: (c) => c.ret_1w, metricLabel: "1 sem" },
  { key: "momentum", title: "Tendencia sostenida", hint: "Suben esta semana y también en el último mes.", metric: (c) => c.ret_4w, metricLabel: "4 sem" },
  { key: "dips", title: "Debajo de su promedio", hint: "Cotizan por debajo de su promedio de 8 semanas y suelen ser estables.", metric: (c) => c.vs_avg, metricLabel: "vs prom." },
  { key: "blue_chips", title: "Valores estables", hint: "Cartas de $100 USD o más con el precio menos volátil.", metric: (c) => c.ret_8w, metricLabel: "8 sem" },
  { key: "volatile", title: "Más volátiles", hint: "Los precios que más se mueven semana a semana. Más riesgo, más oportunidad.", metric: (c) => c.ret_4w, metricLabel: "4 sem" },
  { key: "valuable", title: "Las más caras", hint: "Las cartas con mayor precio de mercado.", metric: (c) => c.ret_4w, metricLabel: "4 sem" },
];

const ROWS = 6;

export default function ExploreScreen() {
  const t = useTheme();
  const router = useRouter();
  const s = useMemo(() => styles(t), [t]);
  const money = useMoney();
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const [game, setGame] = useState(0);
  const [data, setData] = useState<Explore | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api
      .explore(game || undefined)
      .then((d) => { if (alive) { setData(d); setError(null); } })
      .catch(() => { if (alive) setError("No se pudo cargar Explorar. Intenta de nuevo."); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [game, reload]);

  const gameName = game ? data?.markets.find((m) => m.id === game)?.name : null;
  const index = data?.index;
  const points = (index?.series ?? []).map((p) => ({ label: weekLabel(p.week), value: Number(p.value) }));

  // Al tocar la barra se abre el buscador completo (cartas, sets y sellado) en la misma pestaña.
  if (searching) return <CardSearch autoFocus onCancel={() => setSearching(false)} />;

  return (
    <ScrollView
      style={s.screen}
      contentContainerStyle={s.content}
      refreshControl={<RefreshControl refreshing={false} onRefresh={() => setReload((n) => n + 1)} />}
    >
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Pressable onPress={() => setSearching(true)} style={[s.searchBar, { flex: 1 }]} accessibilityRole="search">
          <SearchIcon color={t.muted} size={18} />
          <Text style={{ color: t.muted, fontSize: 15, flexShrink: 1 }} numberOfLines={1}>Busca cartas, sets o producto sellado…</Text>
        </Pressable>
        <Pressable onPress={() => router.push("/escanear")} style={[s.searchBar, { paddingHorizontal: 12 }]} accessibilityLabel="Escanear carta con la cámara">
          <CameraIcon color={t.accent} size={20} />
        </Pressable>
      </View>
      <ChipRail t={t}>
        <Chip t={t} label="Todos" active={!game} onPress={() => setGame(0)} />
        {(data?.markets ?? []).map((m) => (
          <Chip key={m.id} t={t} label={m.name} active={game === m.id} onPress={() => setGame(m.id)} />
        ))}
      </ChipRail>

      {error && (
        <Pressable onPress={() => setReload((n) => n + 1)}>
          <Text style={s.error}>{error} Toca para reintentar.</Text>
        </Pressable>
      )}
      {loading && !data && <ActivityIndicator style={{ margin: 32 }} color={t.accent} />}

      {data && (
        <View style={{ gap: 16, opacity: loading ? 0.5 : 1 }}>
          {/* Índice del mercado */}
          <View style={[s.card, s.hero]}>
            <View style={[s.heroShine, holoFill()]} />
            <Text style={s.kicker}>Índice MiColector{gameName ? ` · ${gameName}` : " · todos los juegos"}</Text>
            <View style={s.heroRow}>
              <Text style={s.heroValue}>{points.length ? points.at(-1)!.value.toFixed(1) : "—"}</Text>
              <View style={s.pills}>
                <Pill t={t} label="1 sem" value={index?.change_1w ?? null} />
                <Pill t={t} label="4 sem" value={index?.change_4w ?? null} />
                <Pill t={t} label="Periodo" value={index?.change_8w ?? null} />
              </View>
            </View>
            <AreaChart t={t} points={points} height={wide ? 200 : 150} format={(v) => v.toFixed(1)} />
            <Text style={s.hint}>
              Valor total del mercado ponderado por precio, base 100 al inicio del periodo. Si sube, las cartas en conjunto valen más.
            </Text>
          </View>

          {/* Mercados por juego */}
          {!game && data.markets.length > 0 && (
            <View style={{ gap: 8 }}>
              <SectionTitle t={t} title="Mercados" hint="Cómo va cada juego en el periodo. Toca uno para verlo a detalle." />
              <View style={s.grid}>
                {data.markets.map((m) => (
                  <Pressable key={m.id} onPress={() => setGame(m.id)} style={[s.card, s.market, { flexBasis: wide ? "22%" : "44%" }]}>
                    <Text style={s.marketName} numberOfLines={1}>{m.name}</Text>
                    <Sparkline t={t} values={m.series} width={wide ? 180 : 130} height={34} />
                    <View style={s.between}>
                      <Delta t={t} value={m.change_1w} suffix=" sem" />
                      <Delta t={t} value={m.change_8w} suffix=" total" />
                    </View>
                  </Pressable>
                ))}
              </View>
            </View>
          )}

          {/* Listas de cartas */}
          <View style={[s.columns, wide && s.columnsWide]}>
            {CARD_SECTIONS.map((sec) => {
              const items = data[sec.key].slice(0, ROWS);
              if (!items.length) return null;
              return (
                <View key={sec.key} style={[s.card, s.section, wide && s.half]}>
                  <SectionTitle t={t} title={sec.title} hint={sec.hint} />
                  {items.map((c, i) => (
                    <CardRow key={c.id} t={t} s={s} rank={i + 1} c={c} price={money(c.market)} metric={sec.metric(c)} metricLabel={sec.metricLabel} showGame={!game} />
                  ))}
                </View>
              );
            })}
            <SetSection t={t} s={s} wide={wide} title="Sets en tendencia" hint="Sets con valor total de $500 USD o más que más subieron esta semana." sets={data.hot_sets} money={money} />
            <SetSection t={t} s={s} wide={wide} title="Lanzamientos recientes" hint="Los sets más nuevos y cuánto vale el set completo." sets={data.new_sets} money={money} showDate />
          </View>

          <Text style={s.disclaimer}>
            Datos de precios de mercado actualizados cada semana. Rendimientos pasados no garantizan resultados futuros. No es consejo financiero.
          </Text>
          <LegalLinks center />
        </View>
      )}
    </ScrollView>
  );
}

function SectionTitle({ t, title, hint }: { t: Theme; title: string; hint: string }) {
  return (
    <View style={{ gap: 2, marginBottom: 4 }}>
      <Text style={{ color: t.text, fontFamily: t.display, fontSize: 17, fontWeight: "700" }}>{title}</Text>
      <Text style={{ color: t.muted, fontSize: 12 }}>{hint}</Text>
    </View>
  );
}

function Pill({ t, label, value }: { t: Theme; label: string; value: number | null }) {
  const color = value === null ? t.muted : value >= 0 ? t.up : t.down;
  return (
    <View style={{ borderRadius: 12, backgroundColor: t.raised, paddingHorizontal: 12, paddingVertical: 5, alignItems: "center" }}>
      <Text style={{ color, fontSize: 13, fontWeight: "700" }}>{pct(value) ?? "—"}</Text>
      <Text style={{ color: t.muted, fontSize: 10 }}>{label}</Text>
    </View>
  );
}

function Delta({ t, value, suffix = "" }: { t: Theme; value: number | null; suffix?: string }) {
  if (value === null) return <Text style={{ color: t.muted, fontSize: 12 }}>—</Text>;
  return (
    <Text style={{ color: value >= 0 ? t.up : t.down, fontSize: 12, fontWeight: "600" }}>
      {pct(value)}
      <Text style={{ color: t.muted, fontWeight: "400" }}>{suffix}</Text>
    </Text>
  );
}

function CardRow({
  t, s, rank, c, price, metric, metricLabel, showGame,
}: {
  t: Theme; s: ReturnType<typeof styles>; rank: number; c: ExploreCard; price: string;
  metric: number | null; metricLabel: string; showGame: boolean;
}) {
  return (
    <Link href={`/card/${c.id}`} asChild>
      <Pressable style={s.row}>
        <Text style={s.rank}>{rank}</Text>
        <CardImage url={c.image_url} style={s.thumb} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.name} numberOfLines={1}>{c.name}</Text>
          <Text style={s.muted} numberOfLines={1}>
            {showGame ? `${c.game_name} · ` : ""}{c.set_name}
          </Text>
          {c.sub_type && c.sub_type !== "Normal" && <Text style={s.small} numberOfLines={1}>{c.sub_type}</Text>}
        </View>
        <Sparkline t={t} values={c.spark} width={64} height={26} />
        <View style={s.priceCol}>
          <Text style={s.price}>{price}</Text>
          <Delta t={t} value={metric} suffix={` ${metricLabel}`} />
        </View>
      </Pressable>
    </Link>
  );
}

function SetSection({
  t, s, wide, title, hint, sets, money, showDate,
}: {
  t: Theme; s: ReturnType<typeof styles>; wide: boolean; title: string; hint: string; sets: ExploreSet[];
  money: ReturnType<typeof useMoney>; showDate?: boolean;
}) {
  if (!sets.length) return null;
  return (
    <View style={[s.card, s.section, wide && s.half]}>
      <SectionTitle t={t} title={title} hint={hint} />
      {sets.slice(0, ROWS).map((st) => (
        <Link key={st.id} href={`/set/${st.id}`} asChild>
        <Pressable style={s.row}>
          <CardImage url={st.top_image} style={s.thumb} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.name} numberOfLines={1}>{st.name}</Text>
            <Text style={s.muted} numberOfLines={1}>
              {st.game_name} · {st.cards} cartas{showDate && st.published_on ? ` · ${weekLabel(st.published_on)} ${st.published_on.slice(0, 4)}` : ""}
            </Text>
            {st.top_name && <Text style={s.small} numberOfLines={1}>Top: {st.top_name}</Text>}
          </View>
          <View style={s.priceCol}>
            <Text style={s.price}>{money(st.value, { compact: true })}</Text>
            <Delta t={t} value={st.change_pct} suffix=" sem" />
          </View>
        </Pressable>
        </Link>
      ))}
    </View>
  );
}

const styles = (t: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: t.screen },
    content: { padding: 16, paddingBottom: 40, gap: 16, maxWidth: 1200, width: "100%", alignSelf: "center" },
    chips: { gap: 8, alignItems: "center" },
    searchBar: {
      flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: t.card, borderWidth: 1, borderColor: t.border,
      borderRadius: 999, paddingHorizontal: 14, paddingVertical: 12,
    },
    card: { backgroundColor: t.card, borderRadius: 18, borderWidth: 1, borderColor: t.border, padding: 16, gap: 8 },
    kicker: { color: t.accent, fontSize: 11, fontWeight: "700", textTransform: "uppercase", letterSpacing: 1.2 },
    heroRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 },
    heroValue: { color: t.text, fontFamily: t.display, fontSize: 40, fontWeight: "700", letterSpacing: -1 },
    hero: { overflow: "hidden", paddingTop: 18, borderColor: "#3A3160" },
    heroShine: { position: "absolute", top: 0, left: 0, right: 0, height: 3 },
    pills: { flexDirection: "row", gap: 6 },
    hint: { color: t.muted, fontSize: 12 },
    grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
    market: { padding: 12, gap: 6, flexGrow: 1, minWidth: 0 },
    marketName: { color: t.text, fontFamily: t.display, fontSize: 14, fontWeight: "700" },
    between: { flexDirection: "row", justifyContent: "space-between" },
    columns: { gap: 16 },
    columnsWide: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" },
    section: { gap: 4 },
    half: { width: "49.2%" },
    row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.border },
    rank: { color: t.muted, fontFamily: t.display, fontSize: 13, width: 16, textAlign: "center" },
    thumb: { width: 36, height: 50, borderRadius: 3 },
    name: { color: t.text, fontSize: 14, fontWeight: "600" },
    muted: { color: t.muted, fontSize: 12 },
    small: { color: t.muted, fontSize: 11 },
    priceCol: { alignItems: "flex-end", minWidth: 92, gap: 2 },
    price: { color: t.text, fontFamily: t.display, fontSize: 14, fontWeight: "700" },
    error: { color: t.down },
    disclaimer: { color: t.muted, fontSize: 11, textAlign: "center", marginTop: 8 },
  });
