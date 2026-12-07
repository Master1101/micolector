// Explorar (/explorar): gráficas del mercado. Inicio (/) es la portada visual con lo más importante.
// Explorar: termómetro del mercado y listas para invertir (subidas, bajadas, tendencias, ofertas, estables).
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { Link, useLocalSearchParams, useRouter } from "expo-router";
import { CardImage } from "@/components/card-image";
import { CardSearch } from "@/components/card-search";
import { CameraIcon, LockIcon, SearchIcon } from "@/components/icons";
import { LegalLinks } from "@/components/legal-page";
import { AreaChart, Sparkline, weekLabel } from "@/components/charts";
import { Chip } from "@/components/chip";
import { ChipRail } from "@/components/chip-rail";
import { api, ApiError, pct, type Explore, type ExploreCard, type ExploreHistory, type ExplorePeriod, type ExploreSet } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useMoney } from "@/lib/currency";
import { PAGE_MAX, useTheme, type Theme, holoFill } from "@/theme";
import { ExploreSkeleton } from "@/components/skeleton";
import { usePageTitle } from "@/lib/page-title";
import { tr, trn } from "@/lib/i18n";
import { cardPath, setPath } from "@/lib/slug";

type CardList = "gainers" | "losers" | "momentum" | "dips" | "blue_chips" | "volatile" | "valuable";

const CARD_SECTIONS: { key: CardList; title: string; hint: string; metric: (c: ExploreCard) => number | null; metricLabel: string }[] = [
  { key: "gainers", title: tr("Más subieron"), hint: tr("Mayor alza contra la semana pasada (cartas de $5 USD o más)."), metric: (c) => c.ret_1w, metricLabel: tr("1 sem") },
  { key: "losers", title: tr("Más bajaron"), hint: tr("Mayor caída contra la semana pasada. Puede ser oportunidad o señal de alerta."), metric: (c) => c.ret_1w, metricLabel: tr("1 sem") },
  { key: "momentum", title: tr("Tendencia sostenida"), hint: tr("Suben esta semana y también en el último mes."), metric: (c) => c.ret_4w, metricLabel: tr("4 sem") },
  { key: "dips", title: tr("Debajo de su promedio"), hint: tr("Cotizan por debajo de su promedio de 8 semanas y suelen ser estables."), metric: (c) => c.vs_avg, metricLabel: tr("vs prom.") },
  { key: "blue_chips", title: tr("Valores estables"), hint: tr("Cartas de $100 USD o más con el precio menos volátil."), metric: (c) => c.ret_8w, metricLabel: tr("8 sem") },
  { key: "volatile", title: tr("Más volátiles"), hint: tr("Los precios que más se mueven semana a semana. Más riesgo, más oportunidad."), metric: (c) => c.ret_4w, metricLabel: tr("4 sem") },
  { key: "valuable", title: tr("Las más caras"), hint: tr("Las cartas con mayor precio de mercado."), metric: (c) => c.ret_4w, metricLabel: tr("4 sem") },
];

const ROWS = 6;

// Por si la API todavía no manda los periodos (versión vieja en caché).
const DEFAULT_PERIODS: ExplorePeriod[] = [
  { key: "week", label: tr("Semana"), weeks: 1, pro: false },
  { key: "month", label: tr("Mes"), weeks: 4, pro: false },
  { key: "6m", label: tr("6 meses"), weeks: 26, pro: true },
  { key: "12m", label: tr("12 meses"), weeks: 52, pro: true },
];
/** "en la última semana", "en el último mes"… */
const PHRASE: Record<string, string> = { week: tr("la última semana"), month: tr("el último mes"), "6m": tr("los últimos 6 meses"), "12m": tr("los últimos 12 meses") };
const SHORT: Record<string, string> = { week: "sem", month: "mes", "6m": "6 m", "12m": "12 m" };

type Pt = { week: string; value: number };
/** Últimas `weeks` semanas por fecha (más la semana inicial contra la que se compara). */
function lastWeeks(series: Pt[], weeks: number) {
  const last = series.at(-1);
  if (!last) return [];
  const from = new Date(Date.parse(String(last.week).slice(0, 10) + "T00:00:00Z") - weeks * 7 * 86400000).toISOString().slice(0, 10);
  return series.filter((p) => String(p.week).slice(0, 10) >= from);
}
const changeOf = (v: number[]) => (v.length >= 2 && v[0] ? Math.round((v.at(-1)! / v[0] - 1) * 10000) / 100 : null);
const signed = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}%`;

export default function ExploreScreen() {
  const t = useTheme();
  const router = useRouter();
  const s = useMemo(() => styles(t), [t]);
  const money = useMoney();
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  // /explorar?game=3 abre directo en un juego (desde los mosaicos de Inicio).
  const params = useLocalSearchParams<{ game?: string }>();
  const [game, setGame] = useState(() => Number(params.game) || 0);
  useEffect(() => { if (params.game !== undefined) setGame(Number(params.game) || 0); }, [params.game]);
  const [data, setData] = useState<Explore | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  usePageTitle(tr("Explorar"));
  const [searching, setSearching] = useState(false);
  const { user } = useAuth();
  const [period, setPeriod] = useState("month");
  const [pro, setPro] = useState<{ key: string; game: number; data: ExploreHistory } | null>(null);
  const [proLocked, setProLocked] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api
      .explore(game || undefined)
      .then((d) => { if (alive) { setData(d); setError(null); } })
      .catch(() => { if (alive) setError(tr("No se pudo cargar Explorar. Intenta de nuevo.")); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [game, reload]);

  // Las etiquetas vienen de la API en español: se traducen aquí.
  const periods = (data?.periods ?? DEFAULT_PERIODS).map((p) => ({ ...p, label: tr(p.label) }));
  const sel = periods.find((p) => p.key === period) ?? periods[1];
  const unlocked = !sel.pro || !!data?.pro_open || user?.plan === "pro";

  // 6 y 12 meses: se piden aparte; la API revisa el plan y responde 403 si no es Coleccionista.
  useEffect(() => {
    if (!sel.pro || !unlocked) return;
    let alive = true;
    setProLocked(false);
    api
      .exploreHistory(sel.key, game || undefined)
      .then((d) => { if (alive) setPro({ key: sel.key, game, data: d }); })
      .catch((e) => { if (alive && e instanceof ApiError && e.status === 403) setProLocked(true); });
    return () => { alive = false; };
  }, [sel.key, sel.pro, unlocked, game]);

  const locked = sel.pro && (!unlocked || proLocked);
  const proData = sel.pro && !locked && pro?.key === sel.key && pro.game === game ? pro.data : null;
  // Si el periodo está bloqueado, todo lo de abajo se queda en el mes (gratis).
  const shown = locked ? periods.find((p) => !p.pro && p.key === "month") ?? periods[1] : sel;

  const gameName = game ? data?.markets.find((m) => m.id === game)?.name : null;
  const raw: Pt[] = proData ? proData.index.series : lastWeeks((data?.index.series ?? []).map((p) => ({ week: p.week, value: Number(p.value) })), shown.weeks);
  // La gráfica arranca en 0% al inicio del periodo: cada punto es "cuánto cambió desde entonces".
  const base = raw[0]?.value;
  const points = raw.map((p) => ({ label: weekLabel(p.week), value: base ? (p.value / base) * 100 : 100 }));
  const periodChange = changeOf(raw.map((p) => p.value));
  const historyWeeks = proData?.history_weeks ?? data?.history_weeks ?? Math.max(0, (data?.index.series.length ?? 1) - 1);
  const shortHistory = historyWeeks < shown.weeks;
  const marketSeries = (m: Explore["markets"][number]) => {
    const fromPro = proData?.markets.find((x) => x.id === m.id);
    const s = fromPro ? fromPro.series : m.series.slice(-(shown.weeks + 1));
    return { series: s, change: fromPro ? fromPro.change : changeOf(s) };
  };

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
          <Text style={{ color: t.muted, fontSize: 15, flexShrink: 1 }} numberOfLines={1}>{tr("Busca cartas, sets o producto sellado…")}</Text>
        </Pressable>
        <Pressable onPress={() => router.push("/escanear")} style={[s.searchBar, { paddingHorizontal: 12 }]} accessibilityRole="button" accessibilityLabel={tr("Escanear carta con la cámara")}>
          <CameraIcon color={t.accent} size={20} />
        </Pressable>
      </View>
      <ChipRail t={t}>
        <Chip t={t} label={tr("Todos")} active={!game} onPress={() => setGame(0)} />
        {(data?.markets ?? []).map((m) => (
          <Chip key={m.id} t={t} label={m.name} active={game === m.id} onPress={() => setGame(m.id)} />
        ))}
      </ChipRail>

      {error && (
        <Pressable onPress={() => setReload((n) => n + 1)}>
          <Text style={s.error}>{tr("{error} Toca para reintentar.", { error })}</Text>
        </Pressable>
      )}
      {loading && !data && !error && <ExploreSkeleton t={t} />}

      {data && (
        <View style={{ gap: 16, opacity: loading ? 0.5 : 1 }}>
          {/* Índice del mercado */}
          <View style={[s.card, s.hero]}>
            <View style={[s.heroShine, holoFill()]} />
            <Text style={s.kicker}>{tr("Valor del mercado{v}", { v: gameName ? ` · ${gameName}` : tr(" · todos los juegos") })}</Text>

            <View style={[s.periods, !wide && { alignSelf: "stretch" }]} accessibilityRole="tablist">
              {periods.map((p) => {
                const active = p.key === sel.key;
                const lockedChip = p.pro && !data?.pro_open && user?.plan !== "pro";
                return (
                  <Pressable
                    key={p.key}
                    onPress={() => setPeriod(p.key)}
                    accessibilityRole="tab"
                    aria-selected={active}
                    accessibilityLabel={lockedChip ? tr("{label}, plan Coleccionista", { label: p.label }) : p.label}
                    style={[s.period, !wide && { flexGrow: 1, paddingHorizontal: 6 }, active && s.periodActive]}
                  >
                    {lockedChip && <LockIcon color={active ? t.accentText : t.muted} />}
                    <Text style={[s.periodText, active && { color: t.accentText, fontWeight: "700" }]}>{p.label}</Text>
                  </Pressable>
                );
              })}
            </View>

            {locked ? (
              <View style={s.lockBox}>
                <LockIcon color={t.accent} size={22} />
                <Text style={{ color: t.text, fontFamily: t.display, fontSize: 16, fontWeight: "700", textAlign: "center" }}>
                  {tr("La gráfica de {label} es del plan Coleccionista", { label: sel.label })}
                </Text>
                <Text style={{ color: t.muted, fontSize: 13, textAlign: "center" }}>
                  {tr("Con el plan gratis ves la última semana y el último mes.")}
                </Text>
                <Link href="/planes" asChild>
                  <Pressable style={s.lockBtn}><Text style={{ color: t.accentText, fontWeight: "700" }}>{tr("Ver plan Coleccionista")}</Text></Pressable>
                </Link>
              </View>
            ) : sel.pro && !proData ? (
              <ActivityIndicator style={{ margin: 32 }} color={t.accent} />
            ) : (
              <>
                <View style={s.heroRow}>
                  <Text style={[s.heroValue, periodChange !== null && { color: periodChange >= 0 ? t.up : t.down }]}>
                    {periodChange !== null ? signed(periodChange) : "—"}
                  </Text>
                  <Text style={s.heroCaption}>
                    {periodChange === null
                      ? tr("Aún no hay suficientes semanas para medir el cambio.")
                      : tr("Del {label} a hoy, el valor de las cartas {v} {v2}% ({v3}).", { label: points[0].label, v: periodChange >= 0 ? tr("subió") : tr("bajó"), v2: Math.abs(periodChange).toFixed(1), v3: PHRASE[shown.key] ?? shown.label })}
                  </Text>
                </View>
                <AreaChart
                  t={t}
                  points={points}
                  height={wide ? 200 : 150}
                  format={(v) => signed(v - 100)}
                  reference={points.length ? { value: 100, label: `${points[0].label} = 0%` } : undefined}
                  unit={points.length ? tr("desde el {label}", { label: points[0].label }) : undefined}
                  showChange={false}
                />
                {shown.key === "week" && (
                  <Text style={s.note}>{tr("Los precios se actualizan cada lunes, así que la semana compara este lunes contra el anterior.")}</Text>
                )}
                {shortHistory && shown.key !== "week" && (
                  <Text style={s.note}>
                    {trn(historyWeeks, "Por ahora hay {n} semana de historial: la gráfica se va llenando sola cada lunes.", "Por ahora hay {n} semanas de historial: la gráfica se va llenando sola cada lunes.")}
                  </Text>
                )}
              </>
            )}
            <Text style={s.hint}>
              {tr("Cómo se calcula: sumamos el precio de mercado de las cartas y lo comparamos semana a semana con las mismas cartas, así un set nuevo no infla el número.{v}", { v: locked ? "" : tr(" Pasa el mouse o toca la gráfica para ver cada semana.") })}
            </Text>
          </View>

          {/* Mercados por juego */}
          {!game && data.markets.length > 0 && (
            <View style={{ gap: 8 }}>
              <SectionTitle t={t} title={tr("Mercados")} hint={tr("Cuánto cambió el valor de cada juego en {v}. Toca uno para verlo a detalle.", { v: PHRASE[shown.key] ?? shown.label })} />
              <View style={s.grid}>
                {data.markets.map((m) => {
                  const ms = marketSeries(m);
                  return (
                    <Pressable key={m.id} onPress={() => setGame(m.id)} style={[s.card, s.market, { flexBasis: wide ? "22%" : "44%" }]}>
                      <Text style={s.marketName} numberOfLines={1}>{m.name}</Text>
                      <Sparkline t={t} values={ms.series} width={wide ? 180 : 130} height={34} />
                      <Delta t={t} value={ms.change} suffix={" " + (SHORT[shown.key] === "sem" ? tr("en la semana") : SHORT[shown.key] === "mes" ? tr("en el mes") : tr("en {period}", { period: shown.label }))} />
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}

          {/* Listas de cartas */}
          <Text style={s.legend}>
            {tr("En cada carta: la línea es su precio de las últimas 8 semanas y el % es cuánto cambió (sem = contra la semana pasada, 4 sem = contra hace un mes, vs prom. = contra su promedio de 8 semanas).")}
          </Text>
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
            <SetSection t={t} s={s} wide={wide} title={tr("Sets en tendencia")} hint={tr("Sets con valor total de $500 USD o más que más subieron esta semana.")} sets={data.hot_sets} money={money} />
            <SetSection t={t} s={s} wide={wide} title={tr("Lanzamientos recientes")} hint={tr("Los sets más nuevos y cuánto vale el set completo.")} sets={data.new_sets} money={money} showDate />
          </View>

          <Text style={s.disclaimer}>
            {tr("Datos de precios de mercado actualizados cada semana. Rendimientos pasados no garantizan resultados futuros. No es consejo financiero.")}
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
  // En celular la mini gráfica se quita para que se lea el nombre completo de la carta.
  const narrow = useWindowDimensions().width < 480;
  return (
    <Link href={cardPath(c)} asChild>
      <Pressable style={s.row}>
        <Text style={s.rank}>{rank}</Text>
        <CardImage url={c.image_url} style={s.thumb} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.name} numberOfLines={narrow ? 2 : 1}>{c.name}</Text>
          <Text style={s.muted} numberOfLines={1}>
            {showGame ? `${c.game_name} · ` : ""}{c.set_name}
          </Text>
          {c.sub_type && c.sub_type !== "Normal" && <Text style={s.small} numberOfLines={1}>{c.sub_type}</Text>}
        </View>
        {!narrow && <Sparkline t={t} values={c.spark} width={64} height={26} />}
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
        <Link key={st.id} href={setPath(st)} asChild>
        <Pressable style={s.row}>
          <CardImage url={st.top_image} style={s.thumb} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.name} numberOfLines={2}>{st.name}</Text>
            <Text style={s.muted} numberOfLines={1}>
              {st.game_name} · {trn(st.cards, "{n} carta", "{n} cartas")}{showDate && st.published_on ? ` · ${weekLabel(st.published_on)} ${st.published_on.slice(0, 4)}` : ""}
            </Text>
            {st.top_name && <Text style={s.small} numberOfLines={1}>{tr("Top: {top_name}", { top_name: st.top_name })}</Text>}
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
    content: { padding: 16, paddingBottom: 40, gap: 16, maxWidth: PAGE_MAX, width: "100%", alignSelf: "center" },
    chips: { gap: 8, alignItems: "center" },
    searchBar: {
      flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: t.card, borderWidth: 1, borderColor: t.border,
      borderRadius: 999, paddingHorizontal: 14, paddingVertical: 12,
    },
    card: { backgroundColor: t.card, borderRadius: 18, borderWidth: 1, borderColor: t.border, padding: 16, gap: 8 },
    kicker: { color: t.accent, fontSize: 11, fontWeight: "700", textTransform: "uppercase", letterSpacing: 1.2 },
    heroRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 },
    heroValue: { color: t.text, fontFamily: t.display, fontSize: 40, fontWeight: "700", letterSpacing: -1 },
    hero: { overflow: "hidden", paddingTop: 18, borderColor: t.borderStrong },
    heroShine: { position: "absolute", top: 0, left: 0, right: 0, height: 3 },
    heroCaption: { color: t.muted, fontSize: 13, flex: 1, minWidth: 180 },
    periods: { flexDirection: "row", gap: 4, backgroundColor: t.raised, borderRadius: 999, padding: 3, alignSelf: "flex-start" },
    period: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
    periodActive: { backgroundColor: t.accent },
    periodText: { color: t.text, fontSize: 13 },
    lockBox: { alignItems: "center", gap: 8, paddingVertical: 28, paddingHorizontal: 16, borderRadius: 14, borderWidth: 1, borderColor: t.border, borderStyle: "dashed" },
    lockBtn: { backgroundColor: t.accent, borderRadius: 999, paddingHorizontal: 18, paddingVertical: 10, marginTop: 4 },
    note: { color: t.muted, fontSize: 12, fontStyle: "italic" },
    legend: { color: t.muted, fontSize: 12, marginBottom: -8 },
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
