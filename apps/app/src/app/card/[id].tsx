import { useEffect, useMemo, useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { AddToPortfolio } from "@/components/add-to-portfolio";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { PriceAlertBox } from "@/components/price-alerts";
import { CardImage } from "@/components/card-image";
import { LoadError } from "@/components/load-error";
import { CardSkeleton } from "@/components/skeleton";
import { AreaChart, weekLabel } from "@/components/charts";
import { ChangeBadge } from "@/components/chip";
import { Link, Stack, useLocalSearchParams } from "expo-router";
import { api, type EbaySales, type Graded, isGraded, JP_GAMES, JP_ONLY_GAMES, pct, type Card, type HistoryPoint } from "@/lib/api";
import { useCurrency, useMoney } from "@/lib/currency";
import { useTheme, type Theme } from "@/theme";
import { variantWords } from "@/lib/ebay-variant";
import { usePageTitle } from "@/lib/page-title";
import { locale, tr, trn } from "@/lib/i18n";

/** Solo se abren links https (los datos vienen de fuentes externas; nada de "javascript:"). */
const isHttps = (u: unknown): u is string => typeof u === "string" && /^https:\/\//i.test(u);

export default function CardScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTheme();
  const s = useMemo(() => styles(t), [t]);
  const money = useMoney();
  const { currency, rate } = useCurrency();
  const [card, setCard] = useState<Card | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  // En celular la foto va sola en su renglón: el cuadro de PSA baja debajo del precio para no esconderlo.
  const width = useWindowDimensions().width;
  const stacked = width < 600;
  usePageTitle(card ? `${card.name}${card.number ? ` ${card.number}` : ""} · ${card.set_name}` : null);

  useEffect(() => {
    setCard(null);
    setError(null);
    api.card(Number(id)).then(setCard).catch(setError);
  }, [id, attempt]);

  if (error) return <LoadError t={t} error={error} what="carta" onRetry={() => setAttempt((n) => n + 1)} />;
  if (!card) return <CardSkeleton t={t} />;

  // Las certificadas (PSA) van en su propio cuadro; el precio principal es el de la carta suelta.
  const raw = card.prices.filter((p) => !isGraded(p.sub_type));
  // Sin ventas (market vacío) se usa el listado más barato y se avisa con ⚠.
  const main = raw.find((p) => p.market !== null) ?? raw.find((p) => p.low !== null) ?? raw[0];
  const mainListed = isListed(main);
  const mainPrice = main ? priceOf(main) : null;
  const updated = main?.updated_at ? new Date(main.updated_at).toLocaleDateString(locale(), { dateStyle: "medium" }) : null;

  return (
    <ScrollView contentContainerStyle={s.page}>
      {/* En celular el nombre largo se corta con "…" en vez de ensanchar la página. */}
      <Stack.Screen options={{
        title: card.name,
        headerTitle: () => (
          <Text numberOfLines={1} style={{ color: t.text, fontFamily: t.display, fontSize: 17, fontWeight: "600", maxWidth: width - 120 }}>{card.name}</Text>
        ),
      }} />
      <Breadcrumbs t={t} items={[
        { label: tr("Inicio"), href: "/" },
        { label: card.game_name, href: `/buscar?game=${card.game_id}` },
        { label: card.set_name, href: `/set/${card.set_id}` },
        { label: card.name },
      ]} />
      <View style={s.top}>
        <View style={s.left}>
          <CardImage url={card.image_url} style={s.image} large alt={card.name} />
          {!stacked && <GradedBox t={t} card={card} />}
        </View>
        <View style={s.info}>
          <Text style={s.title}>{card.name}</Text>
          <Text style={s.muted}>{card.game_name}</Text>
          <Text style={s.muted}>
            <Link href={`/set/${card.set_id}`} style={{ color: t.accent }}>{card.set_name}</Link>
            {card.number ? ` · #${card.number}` : ""}{card.rarity ? ` · ${card.rarity}` : ""}
          </Text>

          {raw.length > 0 && <View style={s.priceBox}>
            <Text style={s.label}>{mainListed ? tr("Precio listado") : tr("Precio actual")}</Text>
            <Text style={[s.bigPrice, mainListed && { color: t.gold }]}>{mainListed ? `⚠ ${money(mainPrice)}` : money(mainPrice)}</Text>
            {main && main.sub_type !== "Normal" && <Text style={s.muted}>{main.sub_type}</Text>}
            {main?.change_pct != null && main.market_prev != null && (
              <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
                <ChangeBadge t={t} value={main.change_pct} />
                <Text style={s.small}>{tr("vs. semana pasada ({v})", { v: money(main.market_prev) })}</Text>
              </View>
            )}
            {mainListed && (
              <View style={s.listedNote} accessibilityRole="alert">
                <Text style={[s.small, { color: t.gold, fontSize: 13 }]}>
                  {tr("⚠ Aún no hay ventas de esta carta, pero está listada en {v}. Es el precio más bajo al que se ofrece hoy; puede cambiar cuando se venda.", { v: money(mainPrice) })}
                </Text>
              </View>
            )}
          </View>}
          <AddToPortfolio t={t} productId={card.id} prices={raw} defaultSubType={main?.sub_type} />
          <SalesBox t={t} card={card}
            langs={JP_ONLY_GAMES.has(card.game_id) ? ["jp"] : JP_GAMES.has(card.game_id) ? ["en", "jp"] : ["en"]} />
          {stacked && <GradedBox t={t} card={card} />}
          <PriceAlertBox t={t} productId={card.id} subType={main?.sub_type} market={mainPrice} />
          {main?.source === "pricecharting" && isHttps(card.pc_url) && (
            <Pressable onPress={() => Linking.openURL(card.pc_url!)} accessibilityRole="link">
              <Text style={[s.small, { color: t.accent }]}>{tr("Precio de PriceCharting (ventas en eBay y otras tiendas) ↗")}</Text>
            </Pressable>
          )}
          {card.extended?.jp_name && <Text style={s.small}>{tr("Nombre japonés: {jp_name}", { jp_name: card.extended.jp_name })}</Text>}
          {updated && <Text style={s.small}>{tr("Actualizado: {updated} · {v} en USD{v2}", { updated, v: mainListed ? tr("precio de listado") : tr("precio de mercado"), v2: rate ? tr(", convertido a {rate} {currency} por dólar", { rate: formatRate(rate), currency }) : "" })}</Text>}
        </View>
      </View>

      {raw.length > 0 && (
        <View style={s.section}>
          <Text style={s.h2}>{tr("Precio por variante")}</Text>
          <View style={[s.tr, s.th]}>
            <Text style={[s.td, s.tdName, s.thText]}>{tr("Variante")}</Text>
            <Text style={[s.td, s.thText]}>{tr("Mercado")}</Text>
          </View>
          {raw.map((p) => (
            <View key={p.sub_type + p.source} style={s.tr}>
              <Text style={[s.td, s.tdName]}>{p.sub_type}</Text>
              <Text style={[s.td, { fontWeight: "700" }, isListed(p) && { color: t.gold }]}
                accessibilityLabel={isListed(p) ? tr("{v}, sin ventas, precio de listado", { v: money(priceOf(p)) }) : undefined}>
                {isListed(p) ? `⚠ ${money(priceOf(p))}` : money(priceOf(p))}
              </Text>
            </View>
          ))}
          {raw.some(isListed) && <Text style={s.small}>{tr("⚠ Sin ventas todavía: se muestra el precio al que está listada.")}</Text>}
        </View>
      )}

      <OtherVersions t={t} card={card} />

      <History t={t} card={card} subType={main?.sub_type} />

      {isHttps(card.extended?.source_url) && (
        <Pressable onPress={() => Linking.openURL(card.extended.source_url)} style={s.link}>
          <Text style={{ color: t.accent }}>{tr("Ver en la lista oficial de cartas ↗")}</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

/** Últimas ventas de la carta en un solo cuadro: una columna por versión (inglés y japonesa) que se apilan en celular. */
type Price = Card["prices"][number];
/** Sin ventas en la semana: TCGplayer no da precio de mercado pero sí el listado más barato. */
const isListed = (p?: Price) => !!p && p.market === null && p.low !== null;
const priceOf = (p: Price) => p.market ?? p.low;

function SalesBox({ t, card, langs }: { t: Theme; card: Card; langs: ("en" | "jp")[] }) {
  const s = useMemo(() => styles(t), [t]);
  return (
    <View style={s.priceBox}>
      <Text style={s.label}>{tr("Últimas ventas")}</Text>
      <View style={s.salesCols}>
        {langs.map((lang) => <SalesColumn key={lang} t={t} card={card} lang={lang} titled={langs.length > 1} />)}
      </View>
    </View>
  );
}

/** Ventas de la carta en un idioma (en = versión en inglés, jp = versión japonesa). Si fallan, la ficha sigue igual. */
function SalesColumn({ t, card, lang, titled }: { t: Theme; card: Card; lang: "en" | "jp"; titled: boolean }) {
  const s = useMemo(() => styles(t), [t]);
  const money = useMoney();
  const [ebay, setEbay] = useState<EbaySales | null>(null);
  useEffect(() => {
    setEbay(null);
    api.ebay(card.id, lang).then(setEbay).catch(() => setEbay(null));
  }, [card.id, lang]);
  const jp = lang === "jp";
  return (
    <View style={s.salesCol}>
      {titled && <Text style={s.colTitle}>{jp ? tr("Versión japonesa") : tr("Versión en inglés")}</Text>}
      {ebay?.status === "ok" && ebay.avg != null ? (
        <>
          <Text style={s.midPrice}>{money(ebay.sales[0]?.price ?? ebay.avg)}</Text>
          <Text style={s.small}>{tr("{v}, sin certificadas ni lotes{v2}", { v: ebay.sales[0] ? tr("Última venta{v}", { v: ebay.sales[0].date ? `, ${ebay.sales[0].date}` : "" }) : tr("Precio de las últimas ventas"), v2: ebay.fetched_at ? tr(", revisado el {v}", { v: new Date(ebay.fetched_at).toLocaleDateString(locale(), { dateStyle: "medium" }) }) : "" })}</Text>
          {ebay.sales.map((sale, i) => (
            <Text key={i} style={s.small} numberOfLines={1}>
              {money(sale.price)}{sale.date ? ` · ${sale.date}` : ""} · {sale.title}
            </Text>
          ))}
        </>
      ) : (
        <Text style={s.small}>
          {ebay?.status === "none"
            ? tr("No encontramos ventas recientes de esta carta{v}.", { v: jp ? tr(" en japonés") : "" })
            : tr("Estamos juntando las ventas recientes de esta carta. Mientras, revisa la búsqueda:")}
        </Text>
      )}
      <Pressable onPress={() => Linking.openURL(ebayUrl(card, true, lang))} style={[s.outButton, { alignSelf: "flex-start", marginTop: 6 }]}>
        <Text style={s.outText}>{tr("Ver vendidas ↗")}</Text>
      </Pressable>
    </View>
  );
}

/** Cuadro bajo la foto: precio de la carta certificada PSA por grado (mediana de sus últimas 3 ventas). */
function GradedBox({ t, card }: { t: Theme; card: Card }) {
  const s = useMemo(() => styles(t), [t]);
  const money = useMoney();
  const [data, setData] = useState<Graded | null>(null);
  useEffect(() => {
    setData(null);
    api.graded(card.id).then(setData).catch(() => setData(null));
  }, [card.id]);
  const lang = data?.lang ?? (JP_ONLY_GAMES.has(card.game_id) ? "jp" : "en");
  const priced = data?.grades.filter((g) => g.status === "ok" && g.avg != null) ?? [];
  const psa10 = data?.grades.find((g) => g.grade === "psa10");
  const searchable = [tr("PSA 10"), tr("PSA 9")].filter((label) => !priced.some((g) => g.label === label));
  return (
    <View style={[s.priceBox, s.graded]}>
      <Text style={s.h2}>{tr("Gradeadas (PSA)")}</Text>
      {priced.map((g) => (
        <View key={g.grade} style={{ gap: 2, marginTop: 4 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
            <Text style={s.gradeLabel}>{g.label}</Text>
            <Text style={s.gradePrice}>{money(g.avg)}</Text>
          </View>
          {g.sales.map((sale, i) => (
            <Text key={i} style={s.small} numberOfLines={1}>{money(sale.price)}{sale.date ? ` · ${sale.date}` : ""} · {sale.title}</Text>
          ))}
        </View>
      ))}
      <Text style={s.small}>
        {priced.length > 0
          ? tr("Mediana de las últimas 3 ventas de cada grado, solo PSA.")
          : psa10?.status === "none"
            ? tr("No encontramos ventas recientes de esta carta en PSA 10.")
            : tr("Estamos juntando las ventas de PSA 10. Si guardas la carta como PSA en tu portafolio, también buscamos su grado.")}
      </Text>
      {/* Botón de buscar en eBay solo para los grados que aún no tienen precio (si ya hay PSA 10, no se muestra el de PSA 10). */}
      {searchable.length > 0 && (
        <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap", marginTop: 6 }}>
          {searchable.map((g) => (
            <Pressable key={g} onPress={() => Linking.openURL(ebayUrl(card, true, lang, g))} style={s.outButton}>
              <Text style={s.outText}>{tr("{g} vendidas ↗", { g })}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

/** Búsqueda de la carta en eBay: nombre + versión especial (alterna, judge, energy marker dorado...) + número (y el set si no tiene número), "japanese" para la versión japonesa. Vendidas = ventas terminadas. */
function ebayUrl(card: Card, sold: boolean, lang: "en" | "jp", grade?: string) {
  const name = card.name.replace(/\s*\(.*?\)\s*/g, " ").replace(/\s+-\s+[\w/-]+$/, "").trim();
  const q = [name, ...variantWords(card.name), card.number ?? card.set_name, ...(grade ? [grade] : []), ...(lang === "jp" ? ["japanese"] : [])].join(" ");
  const params = new URLSearchParams({ _nkw: q });
  if (sold) { params.set("LH_Sold", "1"); params.set("LH_Complete", "1"); }
  return `https://www.ebay.com/sch/i.html?${params}`;
}

/** La misma carta en el otro idioma (One Piece en inglés <-> japonés): foto, set y precio, con liga a su ficha. */
function OtherVersions({ t, card }: { t: Theme; card: Card }) {
  const s = styles(t);
  const money = useMoney();
  const ov = card.other_versions;
  if (!ov || ov.cards.length === 0) return null;
  const jp = ov.lang === "jp";
  return (
    <View style={s.section}>
      <Text style={s.h2}>{jp ? tr("Versión japonesa") : tr("Versión en inglés")}</Text>
      <Text style={s.small}>
        {jp ? tr("La misma carta impresa en Japón (foto de la lista oficial japonesa). Su precio sale de las ventas recientes de la versión japonesa.") : tr("La misma carta en su edición en inglés.")}
      </Text>
      <View style={s.versions}>
        {ov.cards.map((c) => (
          <Link key={c.id} href={`/card/${c.id}`} asChild>
            <Pressable style={s.version}>
              <CardImage url={c.image_url} style={s.versionImage} />
              <Text style={s.versionName} numberOfLines={2}>{c.name}</Text>
              <Text style={s.small} numberOfLines={1}>{c.set_name}</Text>
              {c.market != null && (
                <Text style={[s.versionPrice, c.listed && { color: t.gold }]}>{c.listed ? `⚠ ${money(c.market)}` : money(c.market)}</Text>
              )}
            </Pressable>
          </Link>
        ))}
      </View>
    </View>
  );
}

/** Historial semanal con gráfica de área y estadísticas de inversión. */
function History({ t, card, subType }: { t: Theme; card: Card; subType?: string }) {
  const s = styles(t);
  const money = useMoney();
  const points = card.history.filter((h: HistoryPoint) => h.sub_type === subType && h.market !== null);
  if (points.length === 0) return null;
  const chart = points.map((p) => ({ label: weekLabel(p.week), value: p.market! }));
  const first = points[0].market!;
  const last = points.at(-1)!.market!;
  const change = first ? ((last - first) / first) * 100 : 0;
  // Semanas reales entre el primer y el último dato (el historial puede tener huecos).
  const span = Math.round((Date.parse(points.at(-1)!.week) - Date.parse(points[0].week)) / (7 * 86400000));
  const st = card.stats;
  return (
    <>
      <View style={s.section}>
        <Text style={s.h2}>{tr("Historial semanal ({subType})", { subType: subType ?? "" })}</Text>
        {points.length >= 2 && (
          <Text style={{ color: change >= 0 ? t.up : t.down, fontWeight: "600" }}>
            {`${change >= 0 ? "▲" : "▼"} ${Math.abs(change).toFixed(1)}% ${trn(span, "en {n} semana", "en {n} semanas")}`}
          </Text>
        )}
        <AreaChart t={t} points={chart} height={180} format={(v) => money(v)} />
      </View>

      {st && (
        <View style={s.section}>
          <Text style={s.h2}>{tr("Indicadores de inversión")}</Text>
          <View style={s.stats}>
            <Stat t={t} label={tr("Rendimiento 1 semana")} value={pct(st.ret_1w)} tone={st.ret_1w} />
            <Stat t={t} label={tr("Rendimiento 4 semanas")} value={pct(st.ret_4w)} tone={st.ret_4w} />
            <Stat t={t} label={tr("Rendimiento 8 semanas")} value={pct(st.ret_8w)} tone={st.ret_8w} />
            <Stat t={t} label={tr("Promedio 8 semanas")} value={money(st.avg_8w)} />
            <Stat t={t} label={tr("Precio vs. promedio")} value={pct(st.vs_avg)} tone={st.vs_avg} />
            <Stat t={t} label={tr("Volatilidad semanal")} value={st.vol === null ? null : `${st.vol.toFixed(1)}% · ${volLabel(st.vol)}`} />
          </View>
          <Text style={s.small}>
            {tr("Volatilidad = cuánto se mueve el precio cada semana en promedio. Debajo de su promedio puede ser buena entrada si la carta es estable.")}
          </Text>
        </View>
      )}

    </>
  );
}

/** Tipo de cambio legible: 17.85, 1,452.30, 0.92. */
function formatRate(r: number) {
  return r.toLocaleString(locale(), { maximumFractionDigits: r >= 100 ? 0 : r >= 1 ? 2 : 4 });
}

function volLabel(v: number) {
  return v < 3 ? tr("baja") : v < 10 ? tr("media") : tr("alta");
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

const styles = (t: Theme) =>
  StyleSheet.create({
    page: { padding: 16, gap: 16, maxWidth: 900, width: "100%", alignSelf: "center" },
    top: { flexDirection: "row", flexWrap: "wrap", gap: 20 },
    // Centrada cuando queda sola en su renglón (celular); a la izquierda de la info en pantallas anchas.
    image: {
      width: 260, height: 362, maxWidth: "100%", borderRadius: 12, marginHorizontal: "auto",
      shadowColor: t.accent, shadowOpacity: 0.35, shadowRadius: 28, shadowOffset: { width: 0, height: 10 },
    },
    info: { flex: 1, minWidth: 260, gap: 6 },
    // Foto y, debajo, el cuadro de gradeadas; en celular se apilan centrados.
    left: { width: 260, maxWidth: "100%", gap: 14, marginHorizontal: "auto" },
    graded: { gap: 4 },
    gradeLabel: { color: t.text, fontWeight: "700", fontSize: 15 },
    gradePrice: { color: t.text, fontFamily: t.display, fontWeight: "700", fontSize: 20 },
    title: { color: t.text, fontFamily: t.display, fontSize: 24, fontWeight: "700" },
    muted: { color: t.muted, fontSize: 14 },
    small: { color: t.muted, fontSize: 12 },
    label: { color: t.muted, fontSize: 13 },
    listedNote: { marginTop: 8, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: "rgba(255, 210, 122, 0.4)", backgroundColor: "rgba(255, 210, 122, 0.08)" },
    priceBox: { backgroundColor: t.card, borderColor: t.borderStrong, borderWidth: 1, borderRadius: 16, padding: 16, gap: 2 },
    bigPrice: { color: t.text, fontFamily: t.display, fontSize: 30, fontWeight: "700" },
    section: { backgroundColor: t.card, borderColor: t.border, borderWidth: 1, borderRadius: 16, padding: 16, gap: 8 },
    h2: { color: t.text, fontFamily: t.display, fontSize: 17, fontWeight: "700" },
    tr: { flexDirection: "row", paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.border },
    th: { borderBottomWidth: 1 },
    thText: { color: t.muted, fontWeight: "600" },
    td: { flex: 1, color: t.text, fontSize: 14 },
    tdName: { flex: 1.6 },
    stats: { flexDirection: "row", flexWrap: "wrap", rowGap: 12, columnGap: 16 },
    link: { alignSelf: "flex-start", paddingVertical: 8 },
    versions: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
    version: { width: 128, gap: 3 },
    versionImage: { width: 128, height: 178, borderRadius: 8 },
    versionName: { color: t.text, fontSize: 13, fontWeight: "600" },
    versionPrice: { color: t.text, fontSize: 13, fontWeight: "700" },
    // Últimas ventas: dos columnas lado a lado; si no caben (celular) se apilan.
    salesCols: { flexDirection: "row", flexWrap: "wrap", columnGap: 20, rowGap: 14, marginTop: 4 },
    salesCol: { flexGrow: 1, flexBasis: 220, minWidth: 0, gap: 2 },
    colTitle: { color: t.text, fontWeight: "700", fontSize: 13 },
    midPrice: { color: t.text, fontFamily: t.display, fontSize: 24, fontWeight: "700" },
    outButton: { borderWidth: 1, borderColor: t.border, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: t.bg },
    outText: { color: t.accent, fontWeight: "600", fontSize: 13 },
  });
