// Inicio: la portada del sitio. Un vistazo visual a lo que pasó esta semana (pulso del mercado, cinta de
// movimientos, mapa de calor por juego, cartas que más suben y bajan, podio, sets nuevos) y tu colección.
// Las gráficas completas viven en Explorar (/explorar). Solo usa periodos gratis (semana y mes).
import { useEffect, useMemo, useState } from "react";
import { Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { Link, useRouter } from "expo-router";
import { AreaChart, Sparkline, weekLabel } from "@/components/charts";
import { CardImage } from "@/components/card-image";
import { CameraIcon, SearchIcon } from "@/components/icons";
import { LegalLinks } from "@/components/legal-page";
import { SetBanner } from "@/components/set-banner";
import { Bone, Loading } from "@/components/skeleton";
import { api, type Explore, type ExploreCard, type ExploreSet, type Portfolio, type PortfolioHistory } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useCurrency, useMoney } from "@/lib/currency";
import { useContentWidth } from "@/lib/layout";
import { usePageTitle } from "@/lib/page-title";
import { PAGE_MAX, holoFill, holoText, useTheme, type Theme } from "@/theme";
import { tr, trn } from "@/lib/i18n";
import { cardPath, setPath } from "@/lib/slug";

type Period = "week" | "month";
const WEEKS: Record<Period, number> = { week: 1, month: 4 };

const signed = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}%`;
const changeOf = (v: number[]) => (v.length >= 2 && v[0] ? (v.at(-1)! / v[0] - 1) * 100 : null);

// react-native-web agrega "hovered" al estado de Pressable.
const isHovered = (st: object) => !!(st as { hovered?: boolean }).hovered;

export default function HomeScreen() {
  const t = useTheme();
  const s = useMemo(() => styles(t), [t]);
  const router = useRouter();
  const money = useMoney();
  const { currency } = useCurrency();
  const { user, ready } = useAuth();
  const inner = Math.min(useContentWidth(), PAGE_MAX) - 32;
  const wide = inner >= 860;
  const [data, setData] = useState<Explore | null>(null);
  const [error, setError] = useState(false);
  const [reload, setReload] = useState(0);
  const [period, setPeriod] = useState<Period>("week");
  usePageTitle(null);

  useEffect(() => {
    let alive = true;
    setError(false);
    api.explore().then((d) => alive && setData(d)).catch(() => alive && setError(true));
    return () => { alive = false; };
  }, [reload]);

  // Índice de todos los juegos: las últimas 4 semanas (Mes, gratis) para la gráfica del pulso.
  const series = (data?.index.series ?? []).map((p) => ({ week: String(p.week), value: Number(p.value) }));
  const month = series.slice(-(WEEKS.month + 1));
  const base = month[0]?.value;
  const points = month.map((p) => ({ label: weekLabel(p.week), value: base ? (p.value / base) * 100 : 100 }));
  const week = data?.index.change_1w ?? changeOf(series.slice(-2).map((p) => p.value));
  const monthChg = data?.index.change_4w ?? changeOf(month.map((p) => p.value));
  const lastWeek = series.at(-1)?.week;

  const pad = wide ? 22 : 16;

  return (
    <ScrollView
      style={s.screen}
      contentContainerStyle={s.content}
      refreshControl={<RefreshControl refreshing={false} onRefresh={() => setReload((n) => n + 1)} />}
    >
      {/* Pulso del mercado */}
      <View style={[s.hero, { padding: pad }]}>
        <View style={[s.heroGlow, glow(t)]} />
        <View style={[s.heroLine, holoFill()]} />
        <View style={[wide ? s.heroRowWide : { gap: 14 }]}>
          <View style={{ flex: wide ? 1 : undefined, gap: 12, minWidth: 0 }}>
            <Text style={s.kicker}>
              {user?.name ? `${tr("Hola, {name}", { name: user.name.split(" ")[0] })} · ` : ""}{tr("Pulso del mercado")}{lastWeek ? ` · ${weekLabel(lastWeek)}` : ""}
            </Text>
            {data ? (
              <Text style={[s.heroTitle, { fontSize: wide ? 40 : 30, lineHeight: wide ? 46 : 36 }]}>
                {week === null ? tr("Las cartas siguen igual") : <>{week >= 0 ? tr("Las cartas subieron") : tr("Las cartas bajaron")}{" "}<Text style={{ color: week >= 0 ? t.up : t.down }}>{Math.abs(week).toFixed(1)}%</Text>{tr(" esta semana")}</>}
              </Text>
            ) : (
              <Text style={[s.heroTitle, { fontSize: wide ? 40 : 30 }]}>
                {tr("Precios de cartas")} <Text style={holoText()}>{currency === "MXN" ? tr("en pesos") : currency === "USD" ? tr("en dólares") : tr("en tu moneda")}</Text>
              </Text>
            )}
            <Text style={s.heroSub}>
              {monthChg !== null && data
                ? tr("En el último mes el mercado {v} {v2}%. Precios de {v3} juegos, cada lunes.", { v: monthChg >= 0 ? tr("ganó") : tr("perdió"), v2: Math.abs(monthChg).toFixed(1), v3: data.markets.length || tr("varios") })
                : tr("Pokémon, Magic, One Piece, Yu-Gi-Oh! y más, actualizados cada lunes.")}
            </Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Pressable onPress={() => router.navigate("/buscar")} style={[s.search, { flex: 1 }]} accessibilityRole="search" accessibilityLabel={tr("Buscar cartas, sets o sellado")}>
                <SearchIcon color={t.muted} size={18} />
                <Text style={{ color: t.muted, fontSize: 15, flexShrink: 1 }} numberOfLines={1}>{tr("Busca una carta o set…")}</Text>
              </Pressable>
              <Pressable onPress={() => router.push("/escanear")} style={[s.scanBtn, holoFill()]} accessibilityRole="button" accessibilityLabel={tr("Escanear carta con la cámara")}>
                <CameraIcon color={t.accentText} size={20} />
              </Pressable>
            </View>
          </View>
          <View style={{ flex: wide ? 1 : undefined, minWidth: 0, gap: 6 }}>
            {points.length >= 2 ? (
              <>
                <View style={s.between}>
                  <Text style={s.small}>{tr("Índice de todos los juegos · último mes")}</Text>
                  {monthChg !== null && <Text style={[s.small, { color: monthChg >= 0 ? t.up : t.down, fontWeight: "700" }]}>{signed(monthChg)}</Text>}
                </View>
                <AreaChart
                  t={t}
                  points={points}
                  height={wide ? 170 : 120}
                  format={(v) => signed(v - 100)}
                  reference={{ value: 100, label: `${points[0].label} = 0%` }}
                  unit={tr("desde el {label}", { label: points[0].label })}
                  showChange={false}
                />
              </>
            ) : !error ? (
              <Loading><Bone t={t} h={wide ? 170 : 120} r={12} /></Loading>
            ) : null}
          </View>
        </View>
      </View>

      {error && (
        <Pressable onPress={() => setReload((n) => n + 1)}>
          <Text style={{ color: t.down }}>{tr("No se pudieron cargar los precios. Toca para reintentar.")}</Text>
        </Pressable>
      )}

      {data && <Ticker t={t} cards={[...data.gainers.slice(0, 8), ...data.losers.slice(0, 8)]} />}

      {/* Tu colección + mapa de calor de los juegos */}
      <View style={wide ? s.split : { gap: 16 }}>
        <View style={wide ? { flex: 1, minWidth: 0 } : undefined}>
          {ready && (user ? <PortfolioCard t={t} fill={wide} /> : <JoinCard t={t} fill={wide} />)}
        </View>
        {data && data.markets.length > 0 && (
          <View style={[s.panel, wide && { flex: 2, minWidth: 0 }]}>
            <View style={s.between}>
              <View style={{ flexShrink: 1 }}>
                <Text style={s.h2}>{tr("Termómetro por juego")}</Text>
                <Text style={s.small}>{tr("Verde sube, rojo baja; más intenso, más movimiento.")}</Text>
              </View>
              <Segmented t={t} value={period} onChange={setPeriod} options={[{ key: "week", label: tr("Semana") }, { key: "month", label: tr("Mes") }]} />
            </View>
            <Heatmap t={t} markets={data.markets} period={period} fill={wide} />
          </View>
        )}
      </View>

      {/* Cartas que más suben y bajan */}
      {data ? (
        <View style={wide ? s.split : { gap: 16 }}>
          <Shelf t={t} title={tr("Las que más suben")} hint={tr("vs. semana pasada")} tone="up" cards={data.gainers} width={wide ? (inner - 16) / 2 : inner} wide={wide} money={money} />
          <Shelf t={t} title={tr("Las que más bajan")} hint={tr("vs. semana pasada")} tone="down" cards={data.losers} width={wide ? (inner - 16) / 2 : inner} wide={wide} money={money} />
        </View>
      ) : !error ? (
        <Loading style={{ flexDirection: "row", gap: 12 }}>
          {[0, 1, 2, 3].map((i) => <Bone key={i} t={t} w={128} h={230} r={14} />)}
        </Loading>
      ) : null}

      {/* Podio y sets nuevos */}
      {data && (
        <View style={wide ? s.split : { gap: 16 }}>
          {data.valuable.length >= 3 && <Podium t={t} cards={data.valuable.slice(0, 3)} money={money} wide={wide} />}
          {data.new_sets.length > 0 && <NewSets t={t} sets={data.new_sets} money={money} wide={wide} />}
        </View>
      )}

      {/* Puerta a Explorar */}
      <Link href="/explorar" asChild>
        <Pressable style={StyleSheet.flatten([s.panel, s.exploreCta])}>
          <View style={{ flex: 1, gap: 4, minWidth: 0 }}>
            <Text style={s.h2}>{tr("Todas las gráficas en Explorar")}</Text>
            <Text style={s.small}>{tr("Índice por juego, tendencias, cartas debajo de su promedio, valores estables y más listas.")}</Text>
          </View>
          {data && <Sparkline t={t} values={series.slice(-9).map((p) => p.value)} width={90} height={36} />}
          <Text style={{ color: t.accent, fontSize: 22 }}>›</Text>
        </Pressable>
      </Link>

      <Text style={s.disclaimer}>{tr("Precios de mercado actualizados cada semana. No es consejo financiero.")}</Text>
      <LegalLinks center />
    </ScrollView>
  );
}

/** Cinta que corre sola con las cartas que más se movieron (en la web; en la app se desliza con el dedo). */
function Ticker({ t, cards }: { t: Theme; cards: ExploreCard[] }) {
  const items = cards.filter((c) => c.ret_1w !== null);
  const [still] = useState(() => Platform.OS !== "web" || (typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches));
  if (!items.length) return null;
  const row = (copy: number) =>
    items.map((c) => (
      <Link key={`${copy}-${c.id}`} href={cardPath(c)} asChild>
        <Pressable style={tk.item} accessibilityLabel={`${c.name}, ${signed(c.ret_1w!)}`}>
          <CardImage url={c.image_url} style={tk.img} />
          <Text style={{ color: t.text, fontSize: 13, fontWeight: "600", maxWidth: 170 }} numberOfLines={1}>{c.name}</Text>
          <Text style={{ color: c.ret_1w! >= 0 ? t.up : t.down, fontSize: 13, fontWeight: "700" }}>
            {c.ret_1w! >= 0 ? "▲" : "▼"} {Math.abs(c.ret_1w!).toFixed(1)}%
          </Text>
        </Pressable>
      </Link>
    ));
  const frame = { backgroundColor: t.card, borderColor: t.border };
  if (still) {
    return (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={[tk.band, frame]} contentContainerStyle={tk.track}>
        {row(0)}
      </ScrollView>
    );
  }
  // Dos copias seguidas y la animación recorre la mitad: así la vuelta no se nota. Se detiene con el mouse encima.
  const anim = {
    animationKeyframes: [{ "0%": { transform: "translateX(0)" }, "100%": { transform: "translateX(-50%)" } }],
    animationDuration: `${Math.max(30, items.length * 4)}s`,
    animationTimingFunction: "linear",
    animationIterationCount: "infinite",
  } as object;
  return (
    <View style={[tk.band, frame]} accessibilityLabel={tr("Cartas que más se movieron esta semana")}>
      <View style={[tk.track, { width: "max-content" } as object, anim]} {...({ dataSet: { ticker: "1" } } as object)}>
        {row(0)}
        {row(1)}
      </View>
    </View>
  );
}

const tk = StyleSheet.create({
  band: { borderWidth: 1, borderRadius: 999, overflow: "hidden" },
  track: { flexDirection: "row", alignItems: "center", gap: 22, paddingHorizontal: 14, paddingVertical: 8 },
  item: { flexDirection: "row", alignItems: "center", gap: 8 },
  img: { width: 20, height: 28, borderRadius: 2 },
});

/** Botones de periodo (Semana / Mes). */
function Segmented<K extends string>({ t, value, onChange, options }: { t: Theme; value: K; onChange: (k: K) => void; options: { key: K; label: string }[] }) {
  return (
    <View style={{ flexDirection: "row", backgroundColor: t.raised, borderRadius: 999, padding: 3, gap: 2 }} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable key={o.key} onPress={() => onChange(o.key)} accessibilityRole="tab" aria-selected={on}
            style={{ paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999, backgroundColor: on ? t.accent : "transparent" }}>
            <Text style={{ color: on ? t.accentText : t.text, fontSize: 12, fontWeight: on ? "700" : "500" }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Mosaicos por juego pintados según cuánto se movió su valor: un mapa de calor del mercado. */
function Heatmap({ t, markets, period, fill }: { t: Theme; markets: Explore["markets"]; period: Period; fill?: boolean }) {
  const router = useRouter();
  // Se mide a sí mismo: el ancho real ya descuenta bordes y relleno del panel.
  const [width, setWidth] = useState(0);
  const cols = heatCols(width, markets.length);
  // La última fila, si queda incompleta, reparte el ancho entre sus mosaicos: sin casillas vacías.
  const lastRow = markets.length % cols;
  const tileW = (i: number) => {
    const n = lastRow && i >= markets.length - lastRow ? lastRow : cols;
    return Math.floor((width - 8 * (n - 1)) / n);
  };
  const rows = markets.map((m) => {
    const series = m.series.slice(-(WEEKS[period] + 1));
    const change = period === "week" ? m.change_1w ?? changeOf(series) : changeOf(series);
    return { ...m, series, change };
  });
  return (
    <View
      // En pantalla ancha el panel puede ser más alto que los mosaicos (junto a Tu colección): las filas se estiran.
      style={[{ flexDirection: "row", flexWrap: "wrap", gap: 8 }, fill && { flex: 1, alignContent: "stretch" }]}
      onLayout={(e) => setWidth(Math.floor(e.nativeEvent.layout.width))}
    >
      {width > 0 && rows.map((m, i) => {
        const tile = tileW(i);
        const c = m.change ?? 0;
        // Intensidad: 0% casi neutro, 8% o más color lleno.
        const a = 0.08 + Math.min(1, Math.abs(c) / 8) * 0.42;
        const bg = m.change === null ? t.raised : c >= 0 ? `rgba(75, 227, 164, ${a.toFixed(2)})` : `rgba(255, 111, 142, ${a.toFixed(2)})`;
        return (
          <Pressable
            key={m.id}
            onPress={() => router.navigate(`/explorar?game=${m.id}`)}
            accessibilityRole="link"
            accessibilityLabel={`${m.name}: ${m.change === null ? tr("sin datos") : signed(c)}`}
            // Base un poco menor y que crezca: medio pixel de redondeo ya no manda un mosaico a la fila siguiente.
            style={(st) => [hm.tile, { flexBasis: tile - 2, flexGrow: 1, backgroundColor: bg, borderColor: isHovered(st) ? t.text : "rgba(255,255,255,0.06)" }]}
          >
            <Text style={{ color: t.text, fontSize: 12, fontWeight: "600" }} numberOfLines={1}>{m.name}</Text>
            <Text style={{ color: t.text, fontFamily: t.display, fontSize: 22, letterSpacing: -0.5 }}>{m.change === null ? "—" : signed(c)}</Text>
            <Sparkline t={{ ...t, up: "#EFFFF8", down: "#FFE9EE" }} values={m.series} width={tile - 20} height={22} />
          </Pressable>
        );
      })}
    </View>
  );
}

const hm = StyleSheet.create({
  tile: { borderRadius: 12, borderWidth: 1, padding: 10, gap: 2, overflow: "hidden", justifyContent: "space-between" },
});

/** Columnas del mapa de calor: entre las que caben (mosaicos de 140 px o más, hasta 6), la que deja menos
 * huecos en la última fila; en empate, la de más columnas (mosaicos más bajos). */
function heatCols(width: number, n: number) {
  const most = Math.max(2, Math.min(6, Math.floor((width + 8) / 148)));
  let best = most;
  let bestGap = Infinity;
  for (let c = most; c >= Math.max(2, most - 2); c--) {
    const gap = n % c ? c - (n % c) : 0;
    if (gap < bestGap) { best = c; bestGap = gap; }
  }
  return best;
}

/** Repisa de cartas grandes: deslizable en celular, en cuadrícula en pantallas anchas. */
function Shelf({ t, title, hint, tone, cards, width, wide, money }: {
  t: Theme; title: string; hint: string; tone: "up" | "down"; cards: ExploreCard[]; width: number; wide: boolean;
  money: ReturnType<typeof useMoney>;
}) {
  const [measured, setMeasured] = useState(0);
  if (!cards.length) return null;
  const color = tone === "up" ? t.up : t.down;
  width = measured || width - 34;
  // En ancho: tantas como quepan en 1 fila (mín. 3). En celular: tarjetas de 128 px que se deslizan.
  const cols = wide ? Math.max(3, Math.floor((width + 10) / 140)) : 0;
  const cardW = wide ? Math.floor((width - 10 * (cols - 1)) / cols) : 128;
  const list = wide ? cards.slice(0, cols) : cards.slice(0, 10);
  const tiles = list.map((c, i) => (
    <Link key={c.id} href={cardPath(c)} asChild>
      <Pressable style={StyleSheet.flatten([sh.card, { width: cardW, backgroundColor: t.raised }])}>
        <View style={{ width: "100%", aspectRatio: 0.72 }}>
          <CardImage url={c.image_url} style={{ width: "100%", height: "100%", borderRadius: 6 }} alt={c.name} />
          <View style={[sh.rank, { backgroundColor: t.bg }]}><Text style={{ color: t.text, fontFamily: t.display, fontSize: 12 }}>{i + 1}</Text></View>
        </View>
        <View style={[sh.badge, { backgroundColor: color }]}>
          <Text style={{ color: t.accentText, fontFamily: t.display, fontSize: 13 }}>{c.ret_1w === null ? "—" : signed(c.ret_1w)}</Text>
        </View>
        <Text style={{ color: t.text, fontSize: 12, fontWeight: "600", minHeight: 30 }} numberOfLines={2}>{c.name}</Text>
        <Text style={{ color: t.text, fontFamily: t.display, fontSize: 13 }} numberOfLines={1}>{money(c.market)}</Text>
        <Text style={{ color: t.muted, fontSize: 11 }} numberOfLines={1}>{c.game_name}</Text>
      </Pressable>
    </Link>
  ));
  return (
    <View style={[panelStyle(t), wide && { flex: 1, minWidth: 0 }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
        <Text style={{ color: t.text, fontFamily: t.display, fontSize: 18, flexShrink: 1 }}>{title}</Text>
        <Text style={{ color: t.muted, fontSize: 12, marginLeft: "auto" }}>{hint}</Text>
      </View>
      {wide ? (
        <View style={{ flexDirection: "row", gap: 10 }} onLayout={(e) => setMeasured(Math.floor(e.nativeEvent.layout.width))}>{tiles}</View>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, alignItems: "flex-start" }}>
          {tiles}
        </ScrollView>
      )}
    </View>
  );
}

const sh = StyleSheet.create({
  card: { borderRadius: 12, padding: 8, gap: 4, borderWidth: 1, borderColor: "transparent" },
  badge: { alignSelf: "flex-start", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, marginTop: 2 },
  rank: { position: "absolute", top: 4, left: 4, width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center", opacity: 0.88 },
});

/** Las 3 cartas más caras en un podio: la más cara al centro y más alta. */
function Podium({ t, cards, money, wide }: { t: Theme; cards: ExploreCard[]; money: ReturnType<typeof useMoney>; wide: boolean }) {
  const order = [1, 0, 2];
  const steps = [64, 92, 44];
  const medal = ["#C9D1E0", "#FFD27A", "#E3A274"];
  // En pantalla ancha va junto a "Recién salidos", que suele ser más alto: el espacio que sobra sube los
  // escalones (hasta 140 px más) en vez de quedar vacío. base = alto del podio sin ese extra.
  const [room, setRoom] = useState(0);
  const [base, setBase] = useState(0);
  const extra = wide && room && base ? Math.max(0, Math.min(140, room - base)) : 0;
  return (
    <View style={[panelStyle(t), wide && { flex: 1, minWidth: 0 }]}>
      <Text style={{ color: t.text, fontFamily: t.display, fontSize: 18 }}>{tr("Las joyas de la semana")}</Text>
      <Text style={{ color: t.muted, fontSize: 12 }}>{tr("Las cartas con mayor precio de mercado.")}</Text>
      <View style={wide ? { flex: 1, justifyContent: "flex-end" } : undefined} onLayout={(e) => setRoom(Math.round(e.nativeEvent.layout.height))}>
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8, marginTop: 8 }} onLayout={(e) => setBase(Math.round(e.nativeEvent.layout.height) + 8 - extra)}>
        {order.map((idx, col) => {
          const c = cards[idx];
          return (
            <Link key={c.id} href={cardPath(c)} asChild>
              <Pressable style={{ flex: 1, alignItems: "center", gap: 6, minWidth: 0 }}>
                <View style={{ width: idx === 0 ? "86%" : "72%", maxWidth: idx === 0 ? 150 : 124, aspectRatio: 0.72 }}>
                  <CardImage url={c.image_url} style={{ width: "100%", height: "100%", borderRadius: 6 }} alt={c.name} />
                </View>
                <Text style={{ color: t.text, fontSize: 12, fontWeight: "600", textAlign: "center" }} numberOfLines={2}>{c.name}</Text>
                <View style={{ alignSelf: "stretch", height: steps[col] + extra, borderTopLeftRadius: 10, borderTopRightRadius: 10, alignItems: "center", justifyContent: "center", gap: 2, backgroundColor: t.raised, borderTopWidth: 3, borderTopColor: medal[idx] }}>
                  <Text style={{ color: medal[idx], fontFamily: t.display, fontSize: 20 }}>{idx + 1}</Text>
                  <Text style={{ color: t.text, fontFamily: t.display, fontSize: 12 }} numberOfLines={1}>{money(c.market, { compact: true })}</Text>
                </View>
              </Pressable>
            </Link>
          );
        })}
      </View>
      </View>
    </View>
  );
}

/** Lanzamientos recientes con su portada. */
function NewSets({ t, sets, money, wide }: { t: Theme; sets: ExploreSet[]; money: ReturnType<typeof useMoney>; wide: boolean }) {
  // En ancho, filas completas de 3 (6 o 3 sets) para que no quede una fila a medias.
  const list = sets.slice(0, wide ? (sets.length >= 6 ? 6 : sets.length >= 3 ? 3 : sets.length) : 8);
  const tile = (x: ExploreSet, w?: number) => (
    <Link key={x.id} href={setPath(x)} asChild>
      <Pressable style={StyleSheet.flatten([ns.tile, { backgroundColor: t.raised }, w ? { width: w } : { flexBasis: "30%", flexGrow: 1, maxWidth: "33%" }])}>
        <SetBanner t={t} banner={x.banner_url} fan={x.fan} fallback={x.top_image} code={x.name.slice(0, 3)} style={ns.banner} />
        <Text style={{ color: t.text, fontSize: 13, fontWeight: "600" }} numberOfLines={1}>{x.name}</Text>
        <Text style={{ color: t.muted, fontSize: 11 }} numberOfLines={1}>
          {x.game_name}{x.published_on ? ` · ${weekLabel(x.published_on)}` : ""}
        </Text>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 4 }}>
          <Text style={{ color: t.text, fontFamily: t.display, fontSize: 13 }} numberOfLines={1}>{money(x.value, { compact: true })}</Text>
          {x.change_pct !== null && (
            <Text style={{ color: x.change_pct >= 0 ? t.up : t.down, fontSize: 12, fontWeight: "700" }}>{signed(x.change_pct)}</Text>
          )}
        </View>
      </Pressable>
    </Link>
  );
  return (
    <View style={[panelStyle(t), wide && { flex: 1, minWidth: 0 }]}>
      <Text style={{ color: t.text, fontFamily: t.display, fontSize: 18 }}>{tr("Recién salidos")}</Text>
      <Text style={{ color: t.muted, fontSize: 12 }}>{tr("Los sets más nuevos y cuánto vale el set completo.")}</Text>
      {wide ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>{list.map((x) => tile(x))}</View>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
          {list.map((x) => tile(x, 200))}
        </ScrollView>
      )}
    </View>
  );
}

const ns = StyleSheet.create({
  tile: { borderRadius: 12, padding: 8, gap: 3, borderWidth: 1, borderColor: "transparent" },
  banner: { width: "100%", aspectRatio: 3 / 2, borderRadius: 8, marginBottom: 4 },
});

/** Resumen de tu colección: valor, cambio de la semana y su línea del último mes. */
function PortfolioCard({ t, fill }: { t: Theme; fill?: boolean }) {
  const money = useMoney();
  const [p, setP] = useState<Portfolio | null>(null);
  const [h, setH] = useState<PortfolioHistory | null>(null);
  useEffect(() => {
    let alive = true;
    api.portfolio("all").then((r) => alive && setP(r)).catch(() => {});
    api.portfolioHistory(4, "all").then((r) => alive && setH(r)).catch(() => {});
    return () => { alive = false; };
  }, []);
  const sum = p?.summary;
  const values = (h?.points ?? []).map((x) => Number(x.value));
  const movers = (p?.items ?? []).filter((i) => i.change_pct !== null && i.market).sort((a, b) => Math.abs(b.change_pct!) - Math.abs(a.change_pct!)).slice(0, 3);
  return (
    <Link href="/portafolio" asChild>
      <Pressable style={StyleSheet.flatten([panelStyle(t), { gap: 6 }, fill && { flex: 1 }])}>
        <Text style={{ color: t.accent, fontSize: 11, fontWeight: "700", letterSpacing: 1.2, textTransform: "uppercase" }}>{tr("Tu colección")}</Text>
        {!sum ? (
          <Loading style={{ gap: 8 }}><Bone t={t} w={180} h={32} /><Bone t={t} h={60} r={10} /></Loading>
        ) : sum.items === 0 ? (
          <>
            <Text style={{ color: t.text, fontFamily: t.display, fontSize: 22 }}>{tr("Aún no tienes cartas")}</Text>
            <Text style={{ color: t.muted, fontSize: 13 }}>{tr("Busca o escanea tus cartas y aquí verás cuánto vale tu colección cada semana.")}</Text>
          </>
        ) : (
          <>
            <Text style={{ color: t.text, fontFamily: t.display, fontSize: 32, letterSpacing: -0.8 }} numberOfLines={1} adjustsFontSizeToFit>{money(sum.value)}</Text>
            <Text style={{ color: t.muted, fontSize: 13 }}>
              {trn(sum.cards, "{n} carta", "{n} cartas")} ·{" "}
              {sum.change_pct === null ? tr("sin cambio aún") : <Text style={{ color: sum.change_pct >= 0 ? t.up : t.down, fontWeight: "700" }}>{tr("{v} esta semana", { v: signed(sum.change_pct) })}</Text>}
            </Text>
            {values.length >= 2 && <AreaLine t={t} values={values} grow={fill} />}
            {movers.length > 0 && (
              <View style={{ gap: 6, marginTop: 4 }}>
                {movers.map((m) => (
                  <View key={m.id} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <CardImage url={m.image_url} style={{ width: 22, height: 30, borderRadius: 2 }} />
                    <Text style={{ color: t.text, fontSize: 12, flex: 1 }} numberOfLines={1}>{m.name}</Text>
                    <Text style={{ color: m.change_pct! >= 0 ? t.up : t.down, fontSize: 12, fontWeight: "700" }}>{signed(m.change_pct!)}</Text>
                  </View>
                ))}
              </View>
            )}
          </>
        )}
        {/* Si la tarjeta es más alta que su contenido (junto al termómetro), el enlace baja al fondo. */}
        {fill && !(sum && sum.items > 0 && values.length >= 2) && <View style={{ flex: 1 }} />}
        <Text style={{ color: t.accent, fontSize: 13, fontWeight: "600", marginTop: 4 }}>{tr("Ver mi portafolio ›")}</Text>
      </Pressable>
    </Link>
  );
}

/** Línea del valor de tu colección que se ajusta al ancho de la tarjeta. */
function AreaLine({ t, values, grow }: { t: Theme; values: number[]; grow?: boolean }) {
  const [size, setSize] = useState({ w: 0, h: 56 });
  // grow: ocupa el alto que sobre en la tarjeta (mín. 56 px, máx. 200 px de línea).
  return (
    <View
      onLayout={(e) => setSize({ w: Math.round(e.nativeEvent.layout.width), h: Math.round(e.nativeEvent.layout.height) })}
      style={grow ? { flex: 1, minHeight: 56, justifyContent: "center" } : { height: 56 }}
    >
      {size.w > 0 && <Sparkline t={t} values={values} width={size.w} height={grow ? Math.min(200, Math.max(56, size.h)) : 56} />}
    </View>
  );
}

/** Sin sesión: invitación a crear cuenta con una pila de cartas foil. */
function JoinCard({ t, fill }: { t: Theme; fill?: boolean }) {
  const router = useRouter();
  return (
    <View style={[panelStyle(t), { overflow: "hidden", gap: 10 }, fill && { flex: 1, justifyContent: "center" }]}>
      <View style={{ flexDirection: "row", height: 74, marginBottom: 4 }}>
        {[-14, 0, 14].map((r, i) => (
          <View key={r} style={{ width: 50, height: 70, borderRadius: 7, marginLeft: i ? -18 : 0, transform: [{ rotate: `${r}deg` }], borderWidth: 2, borderColor: t.card, ...holoFill(), opacity: 0.6 + i * 0.2 }} />
        ))}
      </View>
      <Text style={{ color: t.text, fontFamily: t.display, fontSize: 22 }}>{tr("¿Cuánto vale tu colección?")}</Text>
      <Text style={{ color: t.muted, fontSize: 13 }}>{tr("Agrega tus cartas y ve su valor en pesos cada semana, con alertas de precio.")}</Text>
      {/* Junto al termómetro la tarjeta es alta: lo que incluye la cuenta llena ese espacio. */}
      {fill && (
        <View style={{ gap: 6, marginVertical: 4 }}>
          {[tr("Valor de tu colección en pesos, cada lunes"), tr("Escanea tus cartas con la cámara"), tr("Alertas cuando una carta cambie de precio"), tr("Varios portafolios y vista por set")].map((x) => (
            <View key={x} style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
              <Text style={{ color: t.up, fontSize: 13, fontWeight: "700" }}>✓</Text>
              <Text style={{ color: t.text, fontSize: 13, flexShrink: 1 }}>{x}</Text>
            </View>
          ))}
        </View>
      )}
      <Pressable onPress={() => router.push("/portafolio?modo=registro")} style={[{ borderRadius: 999, paddingVertical: 11, alignItems: "center" }, holoFill()]}>
        <Text style={{ color: t.accentText, fontWeight: "700" }}>{tr("Crear cuenta gratis")}</Text>
      </Pressable>
      <Pressable onPress={() => router.push("/portafolio?modo=entrar")} style={{ alignItems: "center", paddingVertical: 4 }}>
        <Text style={{ color: t.text, fontSize: 13 }}>{tr("Ya tengo cuenta")} · <Text style={{ color: t.accent, fontWeight: "700" }}>{tr("Entrar")}</Text></Text>
      </Pressable>
    </View>
  );
}

const panelStyle = (t: Theme) => ({ backgroundColor: t.card, borderRadius: 18, borderWidth: 1, borderColor: t.border, padding: 16, gap: 10 });

// Brillo foil difuminado detrás del pulso (solo web).
const glow = (t: Theme) => (Platform.OS === "web" ? { backgroundImage: t.gradient, filter: "blur(70px)", opacity: t.glass ? 0 : 0.18 } : { opacity: 0 }) as object;

const styles = (t: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: t.screen },
    content: { padding: 16, paddingBottom: 32, gap: 16, maxWidth: PAGE_MAX, width: "100%", alignSelf: "center" },
    hero: { backgroundColor: t.card, borderRadius: 22, borderWidth: 1, borderColor: t.borderStrong, overflow: "hidden" },
    heroGlow: { position: "absolute", top: -80, right: -60, width: 320, height: 220, borderRadius: 160 },
    heroLine: { position: "absolute", top: 0, left: 0, right: 0, height: 3 },
    heroRowWide: { flexDirection: "row", gap: 28, alignItems: "center" },
    kicker: { color: t.accent, fontSize: 11, fontWeight: "700", textTransform: "uppercase", letterSpacing: 1.2 },
    heroTitle: { color: t.text, fontFamily: t.display, letterSpacing: -1 },
    heroSub: { color: t.muted, fontSize: 14, lineHeight: 20 },
    search: {
      flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: t.bg, borderWidth: 1, borderColor: t.border,
      borderRadius: 999, paddingHorizontal: 14, paddingVertical: 12,
    },
    scanBtn: { borderRadius: 999, width: 48, alignItems: "center", justifyContent: "center" },
    between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" },
    small: { color: t.muted, fontSize: 12 },
    h2: { color: t.text, fontFamily: t.display, fontSize: 18 },
    panel: panelStyle(t),
    split: { flexDirection: "row", gap: 16, alignItems: "stretch" },
    exploreCta: { flexDirection: "row", alignItems: "center", gap: 14 },
    disclaimer: { color: t.muted, fontSize: 11, textAlign: "center" },
  });

