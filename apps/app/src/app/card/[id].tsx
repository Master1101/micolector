import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { AddToPortfolio } from "@/components/add-to-portfolio";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { PriceAlertBox } from "@/components/price-alerts";
import { CardImage } from "@/components/card-image";
import { ShareCardButton } from "@/components/share-card";
import { LoadError } from "@/components/load-error";
import { CardSkeleton } from "@/components/skeleton";
import { AreaChart, weekLabel } from "@/components/charts";
import { ChangeBadge } from "@/components/chip";
import { Link, Stack, useLocalSearchParams } from "expo-router";
import { api, type EbaySales, type Graded, isGraded, JP_ONLY_GAMES, pct, type Card, type HistoryPoint } from "@/lib/api";
import { useCurrency, useMoney } from "@/lib/currency";
import { sheetStyle, useTheme, type Theme } from "@/theme";
import { eventQuery, variantWords } from "@/lib/ebay-variant";
import { openExternal } from "@/lib/open-external";
import { usePageTitle } from "@/lib/page-title";
import { locale, tr, trn } from "@/lib/i18n";
import { cardPath, gamePath, idOf, setPath } from "@/lib/slug";

/** Solo se abren links https (los datos vienen de fuentes externas; nada de "javascript:"). */
const isHttps = (u: unknown): u is string => typeof u === "string" && /^https:\/\//i.test(u);
const JAPANESE_PRICE_GAMES = new Set([85, 1063, 1068, 1080, 1081, 1086]);
function mainRawPrice(raw: Card["prices"], gameId: number) {
  const market = (source: string) => raw.find((p) => p.source === source && p.market !== null);
  if (JAPANESE_PRICE_GAMES.has(gameId)) {
    const live = [market("ebay"), market("pricecharting")].filter((p) => p?.updated_at).sort((a, b) => Date.parse(b!.updated_at!) - Date.parse(a!.updated_at!))[0];
    return live ?? raw.find((p) => p.source === "ebay" || p.source === "pricecharting");
  }
  return market("tcgplayer") ?? raw.find((p) => p.market !== null) ?? raw.find((p) => p.low !== null) ?? raw[0];
}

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
  // Pantallas grandes: la ficha usa más ancho y la foto crece, para no dejar una columna angosta al centro.
  const roomy = width >= 1100;
  // Datos de la imagen para compartir (Vendo / Busco): precio y gráfica de la variante principal.
  const shareData = useCallback(() => {
    const c = card!;
    const raw = c.prices.filter((p) => !isGraded(p.sub_type));
    const main = mainRawPrice(raw, c.game_id);
    const listed = isListed(main);
    return {
      name: c.name,
      setName: c.set_name,
      detail: [c.number ? `#${c.number}` : "", c.rarity ?? ""].filter(Boolean).join(" · "),
      variant: main && main.sub_type !== "Normal" ? main.sub_type : "",
      priceLabel: listed ? tr("Precio listado") : tr("Precio actual"),
      price: main ? `${listed ? "⚠ " : ""}${money(priceOf(main))}` : "—",
      listed,
      points: historyOf(c, main?.sub_type).map((h) => ({ date: Date.parse(h.week), value: h.market! })),
      format: (v: number) => money(v),
      imageUrl: c.image_url,
    };
  }, [card, money]);
  // Con "precio" en el título: así lo buscan en Google ("charizard obsidian flames precio").
  usePageTitle(card ? `${card.name}${card.number ? ` ${card.number}` : ""} · ${card.set_name} · ${tr("precio")}` : null);

  useEffect(() => {
    setCard(null);
    setError(null);
    api.card(idOf(id)).then(setCard).catch(setError);
  }, [id, attempt]);

  if (error) return <LoadError t={t} error={error} what="carta" onRetry={() => setAttempt((n) => n + 1)} />;
  if (!card) return <CardSkeleton t={t} />;

  // Las certificadas (PSA) van en su propio cuadro; el precio principal es el de la carta suelta.
  const raw = card.prices.filter((p) => !isGraded(p.sub_type));
  // Sin ventas (market vacío) se usa el listado más barato y se avisa con ⚠.
  const main = mainRawPrice(raw, card.game_id);
  const mainListed = isListed(main);
  const mainPrice = main ? priceOf(main) : null;
  const updated = main?.updated_at ? new Date(main.updated_at).toLocaleDateString(locale(), { dateStyle: "medium" }) : null;

  return (
    <ScrollView contentContainerStyle={roomy ? [s.page, s.pageWide] : s.page}>
      {/* En celular el nombre largo se corta con "…" en vez de ensanchar la página. */}
      <Stack.Screen options={{
        title: card.name,
        headerTitle: () => (
          <Text numberOfLines={1} style={{ color: t.text, fontFamily: t.display, fontSize: 17, fontWeight: "600", maxWidth: width - 120 }}>{card.name}</Text>
        ),
      }} />
      <Breadcrumbs t={t} items={[
        { label: tr("Inicio"), href: "/" },
        { label: card.game_name, href: gamePath(card.game_name) },
        { label: card.set_name, href: setPath({ id: card.set_id, name: card.set_name }) },
        { label: card.name },
      ]} />
      <View style={s.top}>
        <View style={roomy ? [s.left, s.leftWide] : s.left}>
          <CardImage url={card.image_url} style={roomy ? [s.image, s.imageWide] : s.image} large alt={card.name} />
          {!stacked && <GradedBox t={t} card={card} />}
          {!stacked && <AddToPortfolio t={t} productId={card.id} prices={raw} defaultSubType={main?.sub_type} />}
        </View>
        <View style={s.info}>
          <Text style={s.title}>{card.name}</Text>
          <Text style={s.muted}>{card.game_name}</Text>
          <Text style={s.muted}>
            <Link href={setPath({ id: card.set_id, name: card.set_name })} style={{ color: t.accent }}>{card.set_name}</Link>
            {card.number ? ` · #${card.number}` : ""}{card.rarity ? ` · ${card.rarity}` : ""}
          </Text>
          <View style={{ marginVertical: 4 }}>
            <ShareCardButton t={t} build={shareData} slug={slugOf(card.name, card.number)}
              url={`${typeof location !== "undefined" ? location.host : "micolector.ogcmaster11.workers.dev"}${cardPath(card)}`} />
          </View>

          {raw.length > 0 && <View style={s.priceBox}>
            <Text style={s.label}>{mainListed ? tr("Precio listado") : tr("Precio actual")}</Text>
            <Text style={[s.bigPrice, mainListed && { color: t.gold }]}>{mainListed ? `⚠ ${money(mainPrice)}` : money(mainPrice)}</Text>
            {main?.source && <Text style={s.small}>{main.source === "tcgplayer" ? "Mercado de TCGplayer" : main.source === "ebay" ? "Precio raw de eBay" : "Precio raw de PriceCharting"}</Text>}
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
            {/* Gráfica justo debajo del precio. */}
            <PriceChart t={t} card={card} subType={main?.sub_type} />
          </View>}
          {stacked && <GradedBox t={t} card={card} />}
          {stacked && <AddToPortfolio t={t} productId={card.id} prices={raw} defaultSubType={main?.sub_type} />}
          {/* Solo la versión de la propia carta: inglés, o japonés en los juegos que solo son japoneses. */}
          <SalesBox t={t} card={card} />
          <PriceAlertBox t={t} productId={card.id} subType={main?.sub_type} market={mainPrice} />
          {main?.source === "pricecharting" && isHttps(card.pc_url) && (
            <Pressable onPress={() => openExternal(card.pc_url!)} accessibilityRole="link">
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
        <Pressable onPress={() => openExternal(card.extended.source_url)} style={s.link}>
          <Text style={{ color: t.accent }}>{tr("Ver en la lista oficial de cartas ↗")}</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

type Sale = EbaySales["sales"][number];
type Price = Card["prices"][number];
/** Sin ventas en la semana: TCGplayer no da precio de mercado pero sí el listado más barato. */
const isListed = (p?: Price) => !!p && p.market === null && p.low !== null;
const priceOf = (p: Price) => p.market ?? p.low;

/** Lista de las últimas ventas (fecha y precio, sin el título del anuncio) que se abre y cierra.
 *  La raya de color a la izquierda la une con el precio de arriba: de ahí sale ese precio. */
function SaleRows({ t, sales, heading, open: startOpen }: { t: Theme; sales: Sale[]; heading: string; open: boolean }) {
  const s = useMemo(() => styles(t), [t]);
  const money = useMoney();
  const [open, setOpen] = useState(startOpen);
  if (sales.length === 0) return null;
  return (
    <View style={s.rowsWrap}>
      <Pressable onPress={() => setOpen((o) => !o)} style={s.rowsToggle} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <Text style={s.rowsHeading}>{heading}</Text>
        <Text style={s.rowsCaret}>{open ? "▴" : "▾"}</Text>
      </Pressable>
      {open && sales.map((sale, i) => (
        <View key={i} style={s.saleRow}>
          <Text style={s.saleDate}>{sale.date ?? "—"}</Text>
          <Text style={s.salePrice}>{money(sale.price)}</Text>
        </View>
      ))}
    </View>
  );
}

/** Últimas ventas de la carta suelta en eBay, con la misma forma que el cuadro de PSA. Si fallan, la ficha sigue igual. */
function SalesBox({ t, card }: { t: Theme; card: Card }) {
  const s = useMemo(() => styles(t), [t]);
  const money = useMoney();
  const [ebay, setEbay] = useState<EbaySales | null>(null);
  useEffect(() => {
    setEbay(null);
    api.ebay(card.id, "both").then(setEbay).catch(() => setEbay(null));
  }, [card.id]);
  const ok = ebay?.status === "ok" && ebay.avg != null;
  return (
    <View style={[s.priceBox, s.graded]}>
      <Text style={s.h2}>{tr("Últimas ventas")}</Text>
      {ok ? (
        <>
          <View style={s.gradeHead}>
            <Text style={s.gradeLabel}>{tr("Sin certificar")}</Text>
            <Text style={s.gradePrice}>{money(ebay.sales[0]?.price ?? ebay.avg)}</Text>
          </View>
          <Text style={s.small}>
            {tr("Última venta en eBay, sin certificadas ni lotes{v}.", { v: ebay.fetched_at ? tr(", revisado el {v}", { v: new Date(ebay.fetched_at).toLocaleDateString(locale(), { dateStyle: "medium" }) }) : "" })}
          </Text>
          <SaleRows t={t} sales={ebay.sales} heading={trn(ebay.sales.length, "Última venta", "Últimas {n} ventas")} open={false} />
        </>
      ) : (
        <Text style={s.small}>
          {ebay?.status === "none"
            ? tr("No encontramos ventas recientes de esta carta.")
            : tr("Estamos juntando las ventas recientes de esta carta. Mientras, revisa la búsqueda:")}
        </Text>
      )}
      <Pressable onPress={() => openExternal(ebayUrl(card, true, JP_ONLY_GAMES.has(card.game_id) ? "jp" : "en"))} style={[s.outButton, { alignSelf: "flex-start", marginTop: 6 }]}>
        <Text style={s.outText}>{tr("Ver vendidas ↗")}</Text>
      </Pressable>
    </View>
  );
}

/** Grados que se pueden elegir en la lista del cuadro de PSA. */
const GRADES = [10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => ({ grade: `psa${n}`, label: `PSA ${n}` }));

/** Cuadro bajo la foto: precio de la carta certificada PSA de un grado a la vez (mediana de sus últimas 3 ventas).
 *  Empieza en PSA 10; la lista cambia de grado y, si aún no lo tenemos, lo pide. */
function GradedBox({ t, card }: { t: Theme; card: Card }) {
  const s = useMemo(() => styles(t), [t]);
  const money = useMoney();
  const [data, setData] = useState<Graded | null>(null);
  const [grade, setGrade] = useState("psa10");
  const [picking, setPicking] = useState(false);
  useEffect(() => { setGrade("psa10"); setPicking(false); }, [card.id]);
  useEffect(() => {
    let live = true;
    api.graded(card.id, grade === "psa10" ? undefined : grade).then((d) => live && setData(d)).catch(() => live && setData(null));
    return () => { live = false; };
  }, [card.id, grade]);
  const lang = data?.lang ?? (JP_ONLY_GAMES.has(card.game_id) ? "jp" : "en");
  const label = GRADES.find((g) => g.grade === grade)!.label;
  const g = data?.grades.find((x) => x.grade === grade);
  const priced = g?.status === "ok" && g.avg != null;
  const choose = (next: string) => { setGrade(next); setPicking(false); };
  return (
    <View style={[s.priceBox, s.graded]}>
      <View style={s.gradeTop}>
        <Text style={s.h2}>{tr("Gradeadas (PSA)")}</Text>
        <Pressable onPress={() => setPicking((p) => !p)} style={s.gradeSelect} accessibilityRole="button"
          accessibilityLabel={tr("Calificación: {g}. Cambiar", { g: label })} accessibilityState={{ expanded: picking }}>
          <Text style={s.gradeSelectText}>{label}</Text>
          <Text style={s.rowsCaret}>{picking ? "▴" : "▾"}</Text>
        </Pressable>
      </View>
      {picking && (
        <View style={[s.gradeList, sheetStyle(t)]} accessibilityRole="list">
          {GRADES.map((o) => (
            <Pressable key={o.grade} onPress={() => choose(o.grade)} style={[s.gradeOption, o.grade === grade && { backgroundColor: t.accentSelected }]}
              accessibilityRole="button" accessibilityState={{ selected: o.grade === grade }}>
              <Text style={[s.gradeOptionText, o.grade === grade && { color: t.accent }]}>{o.label}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {priced ? (
        <>
          <View style={s.gradeHead}>
            <Text style={s.gradeLabel}>{label}</Text>
            <Text style={s.gradePrice}>{money(g.avg)}</Text>
          </View>
          <Text style={s.small}>{tr("Mediana de las últimas 3 ventas en {g}, solo PSA.", { g: label })}</Text>
          <Text style={s.small}>{g.source === "ebay" ? "Precio publicado desde eBay." : "Precio publicado desde PriceCharting."}</Text>
          <SaleRows t={t} sales={g.sales} heading={tr("Últimas ventas · {g}", { g: label })} open />
        </>
      ) : (
        <Text style={s.small}>
          {!data
            ? tr("Cargando…")
            : g?.status === "none"
              ? tr("No encontramos ventas recientes de esta carta en {g}.", { g: label })
              : tr("Estamos juntando las ventas de {g}. Si guardas la carta como PSA en tu portafolio, también buscamos su grado.", { g: label })}
        </Text>
      )}
      {/* Botón de buscar en eBay solo si ese grado aún no tiene precio. */}
      {!priced && data && (
        <Pressable onPress={() => openExternal(ebayUrl(card, true, lang, label))} style={[s.outButton, { alignSelf: "flex-start", marginTop: 6 }]}>
          <Text style={s.outText}>{tr("{g} vendidas ↗", { g: label })}</Text>
        </Pressable>
      )}
    </View>
  );
}

/** Búsqueda de la carta en eBay: nombre + etiqueta de torneo/evento + versión especial (alterna, judge, energy marker dorado...) + número (y el set si no tiene número), "japanese" para la versión japonesa. Vendidas = ventas terminadas. */
function ebayUrl(card: Card, sold: boolean, lang: "en" | "jp", grade?: string) {
  const name = card.name.replace(/\s*\(.*?\)\s*/g, " ").replace(/\s+-\s+[\w/-]+$/, "").trim();
  // Torneos, eventos y packs especiales: la etiqueta completa sin paréntesis ("1st Anniversary Event Winner").
  const events = eventQuery(card.name, card.set_name);
  const joined = events.join(" ").toLowerCase();
  const q = [name, ...events, ...variantWords(card.name).filter((w) => !joined.includes(w.toLowerCase())), card.number ?? card.set_name, ...(grade ? [grade] : []), ...(lang === "jp" ? ["japanese"] : [])].join(" ");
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
          <Link key={c.id} href={cardPath(c)} asChild>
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

/** Puntos del historial semanal de la variante principal. */
function historyOf(card: Card, subType?: string) {
  return card.history.filter((h: HistoryPoint) => h.sub_type === subType && h.market !== null);
}

/** Gráfica del precio semanal, dentro del cuadro del precio. */
function PriceChart({ t, card, subType }: { t: Theme; card: Card; subType?: string }) {
  const s = useMemo(() => styles(t), [t]);
  const money = useMoney();
  const points = historyOf(card, subType);
  if (points.length === 0) return null;
  const chart = points.map((p) => ({ label: weekLabel(p.week), value: p.market! }));
  const first = points[0].market!;
  const last = points.at(-1)!.market!;
  const change = first ? ((last - first) / first) * 100 : 0;
  // Semanas reales entre el primer y el último dato (el historial puede tener huecos).
  const span = Math.round((Date.parse(points.at(-1)!.week) - Date.parse(points[0].week)) / (7 * 86400000));
  return (
    <View style={s.chartWrap}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 6 }}>
        <Text style={s.label}>{tr("Historial semanal ({subType})", { subType: subType ?? "" })}</Text>
        {points.length >= 2 && (
          <Text style={{ color: change >= 0 ? t.up : t.down, fontWeight: "600", fontSize: 13 }}>
            {`${change >= 0 ? "▲" : "▼"} ${Math.abs(change).toFixed(1)}% ${trn(span, "en {n} semana", "en {n} semanas")}`}
          </Text>
        )}
      </View>
      <AreaChart t={t} points={chart} height={150} format={(v) => money(v)} />
    </View>
  );
}

/** Estadísticas de inversión de la carta (la gráfica ya va bajo el precio). */
function History({ t, card, subType }: { t: Theme; card: Card; subType?: string }) {
  const s = styles(t);
  const money = useMoney();
  const st = card.stats;
  if (historyOf(card, subType).length === 0 || !st) return null;
  return (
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
  );
}

/** Nombre de archivo sin acentos ni símbolos: "piccolo-sb02-043". */
function slugOf(name: string, number: string | null) {
  const base = `${name} ${number ?? ""}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return base.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "carta";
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
    pageWide: { maxWidth: 1180, padding: 24, gap: 20 },
    leftWide: { width: 380 },
    imageWide: { width: 380, height: 528 },
    top: { flexDirection: "row", flexWrap: "wrap", gap: 20 },
    // Centrada cuando queda sola en su renglón (celular); a la izquierda de la info en pantallas anchas.
    image: {
      width: 312, height: 434, maxWidth: "100%", borderRadius: 12, marginHorizontal: "auto",
      shadowColor: t.accent, shadowOpacity: 0.35, shadowRadius: 28, shadowOffset: { width: 0, height: 10 },
    },
    info: { flex: 1, minWidth: 260, gap: 6 },
    // Foto y, debajo, el cuadro de gradeadas; en celular se apilan centrados.
    left: { width: 312, maxWidth: "100%", gap: 14, marginHorizontal: "auto" },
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
    chartWrap: { marginTop: 12, gap: 4 },
    // PSA y últimas ventas: grado y precio en un renglón; abajo la lista de ventas unida al precio por una raya de color.
    gradeTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
    gradeHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", marginTop: 6 },
    gradeSelect: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderColor: t.borderStrong, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: t.bg },
    gradeSelectText: { color: t.text, fontWeight: "700", fontSize: 13 },
    gradeList: { flexDirection: "row", flexWrap: "wrap", gap: 6, padding: 8, borderRadius: 12, borderWidth: 1, borderColor: t.border },
    gradeOption: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, minWidth: 64, alignItems: "center" },
    gradeOptionText: { color: t.text, fontWeight: "600", fontSize: 13 },
    rowsWrap: { marginTop: 8, borderLeftWidth: 2, borderColor: t.accent, paddingLeft: 10, gap: 2 },
    rowsToggle: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 2 },
    rowsHeading: { color: t.muted, fontSize: 12, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.5 },
    rowsCaret: { color: t.muted, fontSize: 12 },
    saleRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 3, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.border },
    saleDate: { color: t.muted, fontSize: 13 },
    salePrice: { color: t.text, fontSize: 13, fontWeight: "700" },
    outButton: { borderWidth: 1, borderColor: t.border, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: t.bg },
    outText: { color: t.accent, fontWeight: "600", fontSize: 13 },
  });
