// Portafolio: sin sesión muestra entrar / crear cuenta; con sesión, el valor total y las cartas guardadas.
import { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Platform, Pressable, RefreshControl, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { Link, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { AreaChart, weekLabel } from "@/components/charts";
import { AlertsList } from "@/components/price-alerts";
import { SetProgressList } from "@/components/set-progress";
import { ChipRail } from "@/components/chip-rail";
import {
  activeCount, applyPortfolioFilter, KindChips, PortfolioFilterPanel, SortChips, type PortfolioFilter,
} from "@/components/portfolio-filters";
import { WideItems, WidePage, WIDE, useWideGrid } from "@/components/wide-layout";
import { ProductRow, ProductTile, readViewMode, saveViewMode, useGridColumns, ViewToggle, type ViewMode } from "@/components/product-views";
import { api, pct, type Portfolio, type PortfolioHistory, type PortfolioItem } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useMoney } from "@/lib/currency";
import { useTheme, type Theme, holoFill } from "@/theme";

export default function PortfolioScreen() {
  const t = useTheme();
  const { user, ready } = useAuth();
  if (!ready) return <ActivityIndicator style={{ marginTop: 32 }} color={t.accent} />;
  return user ? <PortfolioView t={t} /> : <AuthForm t={t} />;
}

function AuthForm({ t }: { t: Theme }) {
  const s = useMemo(() => styles(t), [t]);
  const { login, register } = useAuth();
  const { modo } = useLocalSearchParams<{ modo?: string }>();
  const [mode, setMode] = useState<"login" | "register">(modo === "entrar" ? "login" : "register");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showPass, setShowPass] = useState(false);

  const submit = async () => {
    if (!email.trim() || !password) { setError("Escribe tu correo y tu contraseña."); return; }
    setBusy(true);
    setError(null);
    try {
      if (mode === "login") await login(email, password);
      else await register(email, password, name || undefined);
    } catch (e) {
      setError((e as Error).message || "No se pudo continuar.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[s.screen, { paddingHorizontal: 16 }]}>
      <View style={s.authCard}>
        <Text style={s.title}>{mode === "register" ? "Crea tu cuenta" : "Inicia sesión"}</Text>
        <Text style={s.muted}>Guarda tus cartas y producto sellado, y mira cuánto vale tu colección cada semana.</Text>
        {mode === "register" && (
          <TextInput style={s.input} placeholder="Tu nombre (opcional)" placeholderTextColor={t.muted} value={name} onChangeText={setName} />
        )}
        <TextInput
          style={s.input} placeholder="Correo" placeholderTextColor={t.muted} value={email} onChangeText={setEmail}
          autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" inputMode="email"
        />
        <View>
          <TextInput
            style={[s.input, { paddingRight: 84 }]} placeholder={mode === "register" ? "Contraseña (8 o más caracteres)" : "Contraseña"}
            placeholderTextColor={t.muted} value={password} onChangeText={setPassword} secureTextEntry={!showPass}
            autoComplete={mode === "register" ? "new-password" : "current-password"} onSubmitEditing={submit}
          />
          <Pressable onPress={() => setShowPass((v) => !v)} hitSlop={8} style={s.showPass} accessibilityLabel={showPass ? "Ocultar contraseña" : "Mostrar contraseña"}>
            <Text style={{ color: t.accent, fontSize: 13, fontWeight: "600" }}>{showPass ? "Ocultar" : "Mostrar"}</Text>
          </Pressable>
        </View>
        {error && <Text style={{ color: t.down }}>{error}</Text>}
        {mode === "register" && (
          <Text style={[s.muted, { fontSize: 12 }]}>
            Al crear tu cuenta aceptas los <Link href="/terminos" style={{ color: t.accent }}>Términos de uso</Link> y el{" "}
            <Link href="/privacidad" style={{ color: t.accent }}>Aviso de privacidad</Link>.
          </Text>
        )}
        <Pressable onPress={submit} disabled={busy} style={[s.primary, busy && { opacity: 0.6 }]}>
          <Text style={s.primaryText}>{busy ? "Un momento…" : mode === "register" ? "Crear cuenta" : "Entrar"}</Text>
        </Pressable>
        <Pressable onPress={() => { setMode(mode === "login" ? "register" : "login"); setError(null); }}>
          <Text style={s.link}>{mode === "login" ? "¿No tienes cuenta? Créala aquí" : "¿Ya tienes cuenta? Inicia sesión"}</Text>
        </Pressable>
      </View>
    </View>
  );
}

function PortfolioView({ t }: { t: Theme }) {
  const s = useMemo(() => styles(t), [t]);
  const money = useMoney();
  const router = useRouter();
  const { user } = useAuth();
  const { width } = useWindowDimensions();
  // En pantallas anchas: valor y gráfica a la mitad, tus sets a la otra mitad, y filtros a la derecha de las cartas.
  const wide = width >= WIDE;
  const narrowGrid = useGridColumns();
  const wideGrid = useWideGrid();
  const { cols, tileWidth } = wide ? wideGrid : narrowGrid;
  const [filter, setFilter] = useState<PortfolioFilter>({});
  const [showFilters, setShowFilters] = useState(false);
  const update = (p: Partial<PortfolioFilter>) => setFilter((f) => ({ ...f, ...p }));
  const [data, setData] = useState<Portfolio | null>(null);
  const [history, setHistory] = useState<PortfolioHistory | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [view, setView] = useState<ViewMode>(readViewMode);
  const [editing, setEditing] = useState(false);
  const [loads, setLoads] = useState(0);

  const load = useCallback(() => {
    setRefreshing(true);
    setLoads((n) => n + 1);
    api.portfolio()
      .then((d) => { setData(d); setError(null); })
      .catch((e) => setError((e as Error).message))
      .finally(() => setRefreshing(false));
    // La gráfica es extra: si falla, el resto del portafolio sigue funcionando.
    api.portfolioHistory(26).then(setHistory).catch(() => setHistory(null));
  }, []);

  // Se recarga cada vez que se abre la pestaña (por si se agregaron cartas desde Buscar o una ficha).
  useFocusEffect(load);

  const changeQty = async (item: PortfolioItem, qty: number) => {
    try {
      if (qty < 1) await api.removeFromPortfolio(item.id);
      else await api.setQuantity(item.id, qty);
      load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const sum = data?.summary;
  const all = data?.items ?? [];
  const items = useMemo(() => applyPortfolioFilter(all, filter), [all, filter]);
  const extras = activeCount(filter);
  const filtering = extras > 0 || !!filter.q?.trim();
  const clear = () => setFilter((f) => ({ sort: f.sort }));
  const clearLink = (
    <Pressable onPress={clear}><Text style={[s.link, { fontSize: 13 }]}>Limpiar filtros</Text></Pressable>
  );

  const summary = (
    <View style={[s.summary, wide && { flex: 1 }]}>
      <View style={[s.shine, holoFill()]} />
      <Text style={s.kicker}>Valor de tu portafolio</Text>
      <Text style={s.big}>{sum ? money(sum.value) : "—"}</Text>
      <View style={{ flexDirection: "row", gap: 16, flexWrap: "wrap" }}>
        <Text style={{ color: sum?.change_pct == null ? t.muted : sum.change_pct >= 0 ? t.up : t.down, fontWeight: "600" }}>
          {pct(sum?.change_pct) ?? "—"} <Text style={s.muted}>vs. semana pasada</Text>
        </Text>
        <Text style={s.muted}>{sum ? `${sum.cards} ${sum.cards === 1 ? "pieza" : "piezas"} · ${sum.items} distintas` : ""}</Text>
      </View>
      {!!data?.items.length && history && (
        <View style={{ marginTop: 10, gap: 4 }}>
          <Text style={s.kicker}>Cómo ha cambiado su valor</Text>
          <AreaChart
            t={t}
            points={history.points.map((p) => ({ label: weekLabel(p.week), value: p.value }))}
            height={wide ? 170 : 140}
            format={(v) => money(v, { compact: true })}
          />
          <Text style={[s.muted, { fontSize: 11 }]}>Lo que tienes hoy, valuado con el precio de cada semana.</Text>
        </View>
      )}
    </View>
  );

  const search = (
    <TextInput
      style={s.search}
      placeholder="Busca en tu portafolio por nombre, set o número…"
      placeholderTextColor={t.muted}
      value={filter.q ?? ""}
      onChangeText={(q) => update({ q })}
      autoCorrect={false}
    />
  );

  const buttons = (
    <>
      {!!data?.items.length && (
        <Pressable onPress={() => setEditing((v) => !v)} style={[s.button, editing && s.buttonOn]}>
          <Text style={[s.buttonText, editing && { color: t.accentText }]}>{editing ? "Listo" : "Editar"}</Text>
        </Pressable>
      )}
      {Platform.OS === "web" && !!data?.items.length && (
        <Pressable onPress={() => downloadCsv(all)} style={s.button} accessibilityLabel="Descargar portafolio en CSV">
          <Text style={s.buttonText}>CSV</Text>
        </Pressable>
      )}
      <Pressable onPress={() => router.push("/lote")} style={s.button}><Text style={s.buttonText}>＋ En lote</Text></Pressable>
      <ViewToggle t={t} view={view} onChange={(v) => { setView(v); saveViewMode(v); }} />
    </>
  );

  const count = data?.items.length ? (
    <Text style={s.muted}>
      {filtering ? `${items.length} de ${all.length} cartas y productos` : `${all.length} cartas y productos`}
    </Text>
  ) : null;

  const header = wide ? (
    <View style={{ gap: 12, paddingVertical: 16 }}>
      <View style={{ flexDirection: "row", gap: 16, alignItems: "stretch" }}>
        <View style={{ flex: 1.2, minWidth: 0 }}>{summary}</View>
        <View style={{ flex: 1, minWidth: 0 }}><SetProgressList t={t} refreshKey={loads} panel /></View>
      </View>
      <AlertsList t={t} refreshKey={loads} hideEmpty />
      {error && <Text style={{ color: t.down }}>{error}</Text>}
      {!!data?.items.length && (
        <View style={s.toolbar}>
          <View style={{ flex: 1, minWidth: 240 }}>{search}</View>
          {buttons}
        </View>
      )}
      {count}
    </View>
  ) : (
    <View style={{ gap: 12, paddingVertical: 16 }}>
      {summary}
      {error && <Text style={{ color: t.down }}>{error}</Text>}
      <AlertsList t={t} refreshKey={loads} hideEmpty />
      <SetProgressList t={t} refreshKey={loads} />
      {!!data?.items.length && <>
        {search}
        <ChipRail t={t} label="Tipo:"><KindChips t={t} f={filter} onChange={update} /></ChipRail>
        <ChipRail t={t} label="Ordenar:"><SortChips t={t} f={filter} onChange={update} /></ChipRail>
      </>}
      <View style={s.toolbar}>
        {!!data?.items.length && (
          <Pressable onPress={() => setShowFilters((v) => !v)} style={s.button}>
            <Text style={s.buttonText}>{showFilters ? "Ocultar filtros" : "Más filtros"}{extras ? ` (${extras})` : ""}</Text>
          </Pressable>
        )}
        {filtering && clearLink}
        <View style={{ flex: 1 }} />
        {buttons}
      </View>
      {showFilters && !!data?.items.length && <PortfolioFilterPanel t={t} items={all} f={filter} onChange={update} />}
      {count}
    </View>
  );

  const sidebar = data?.items.length ? (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={s.sideTitle}>Filtros{extras ? ` (${extras})` : ""}</Text>
        {filtering && clearLink}
      </View>
      <Text style={s.sideLabel}>Tipo</Text>
      <View style={s.wrap}><KindChips t={t} f={filter} onChange={update} /></View>
      <Text style={s.sideLabel}>Ordenar</Text>
      <View style={s.wrap}><SortChips t={t} f={filter} onChange={update} /></View>
      <View style={s.divider} />
      <PortfolioFilterPanel t={t} items={all} f={filter} onChange={update} sidebar />
    </>
  ) : undefined;

  const stepper = (item: PortfolioItem) => (
    <View style={s.stepper}>
      <Pressable onPress={() => changeQty(item, item.quantity - 1)} style={s.step} accessibilityLabel="Quitar uno">
        <Text style={s.stepText}>{item.quantity === 1 ? "✕" : "−"}</Text>
      </Pressable>
      <Text style={{ color: t.text, fontWeight: "700", minWidth: 24, textAlign: "center" }}>{item.quantity}</Text>
      <Pressable onPress={() => changeQty(item, item.quantity + 1)} style={s.step} accessibilityLabel="Agregar uno">
        <Text style={s.stepText}>+</Text>
      </Pressable>
    </View>
  );

  const props = (item: PortfolioItem) => ({
    t,
    href: `/card/${item.product_id}`,
    image: item.image_url,
    title: item.name,
    line1: `${item.set_name}${item.number ? ` · ${item.number}` : ""}`,
    line2: `${item.game_name} · ${item.sub_type}`,
    price: item.market == null ? "Sin precio" : money(item.market * item.quantity),
    change: item.change_pct,
    note: item.quantity > 1 && item.market != null ? `${item.quantity} × ${money(item.market)}` : null,
    footer: editing ? stepper(item) : undefined,
  });

  const empty = !data ? (
    <ActivityIndicator style={{ margin: 24 }} color={t.accent} />
  ) : all.length ? (
    <View style={{ alignItems: "center", gap: 10, marginTop: 24 }}>
      <Text style={s.muted}>Nada de tu portafolio coincide con estos filtros.</Text>
      {clearLink}
    </View>
  ) : (
    <View style={{ alignItems: "center", gap: 10, marginTop: 24 }}>
      <Text style={s.muted}>Tu portafolio está vacío.</Text>
      <Text style={s.muted}>En Buscar o Explorar, toca "Seleccionar", elige varias y agrégalas; o usa el botón de la ficha de cada carta.</Text>
      <Pressable onPress={() => router.push("/buscar")} style={s.primary}><Text style={s.primaryText}>Buscar cartas</Text></Pressable>
      <Pressable onPress={() => router.push("/lote")}><Text style={s.link}>o pega tu lista y agrégalas en lote</Text></Pressable>
    </View>
  );

  if (wide) {
    return (
      <WidePage t={t} header={header} sidebar={sidebar}>
        <WideItems
          items={items}
          grid={view === "grid"}
          empty={empty}
          render={(item) => (view === "grid"
            ? <ProductTile key={item.id} {...props(item)} width={tileWidth} />
            : <ProductRow key={item.id} {...props(item)} />)}
        />
      </WidePage>
    );
  }

  return (
    <FlatList
      key={view === "grid" ? `grid-${cols}` : "list"}
      style={s.screen}
      contentContainerStyle={s.list}
      data={items}
      numColumns={view === "grid" ? cols : 1}
      columnWrapperStyle={view === "grid" ? { gap: 8 } : undefined}
      keyExtractor={(i) => String(i.id)}
      ListHeaderComponent={header}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
      ListEmptyComponent={empty}
      renderItem={({ item }) => (view === "grid" ? <ProductTile {...props(item)} width={tileWidth} /> : <ProductRow {...props(item)} />)}
    />
  );
}

/** Descarga el portafolio como CSV (solo web). Precios en USD, como vienen de la API. */
function portfolioCsv(items: PortfolioItem[]) {
  const cell = (v: unknown) => {
    const x = v == null ? "" : String(v);
    return /[",\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x;
  };
  const head = ["Nombre", "Juego", "Set", "Número", "Rareza", "Variante", "Cantidad", "Precio USD", "Total USD", "Cambio semanal %"];
  const rows = items.map((i) => [
    i.name, i.game_name, i.set_name, i.number, i.rarity, i.sub_type, i.quantity,
    i.market?.toFixed(2), i.market == null ? null : (i.market * i.quantity).toFixed(2), i.change_pct?.toFixed(1),
  ]);
  return [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
}

function downloadCsv(items: PortfolioItem[]) {
  const blob = new Blob(["\ufeff" + portfolioCsv(items)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `micolector-portafolio-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const styles = (t: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: t.screen },
    list: { paddingHorizontal: 16, paddingBottom: 32, gap: 8, maxWidth: 900, width: "100%", alignSelf: "center" },
    authCard: {
      marginVertical: 16, padding: 20, gap: 12, maxWidth: 420, width: "100%", alignSelf: "center",
      backgroundColor: t.card, borderRadius: 16, borderWidth: 1, borderColor: t.border,
    },
    title: { color: t.text, fontFamily: t.display, fontSize: 22, fontWeight: "700" },
    muted: { color: t.muted, fontSize: 13, textAlign: "left" },
    input: {
      color: t.text, backgroundColor: t.bg, borderWidth: 1, borderColor: t.border, borderRadius: 10,
      paddingHorizontal: 12, paddingVertical: 11, fontSize: 16,
    },
    showPass: { position: "absolute", right: 12, top: 0, bottom: 0, justifyContent: "center" },
    primary: { ...holoFill(), borderRadius: 10, paddingHorizontal: 16, paddingVertical: 12, alignItems: "center" },
    primaryText: { color: t.accentText, fontWeight: "700", fontSize: 15 },
    link: { color: t.accent, fontSize: 14, textAlign: "center" },
    summary: { backgroundColor: t.card, borderRadius: 18, borderWidth: 1, borderColor: "#3A3160", padding: 16, paddingTop: 18, gap: 4, overflow: "hidden" },
    shine: { position: "absolute", top: 0, left: 0, right: 0, height: 3 },
    kicker: { color: t.accent, fontSize: 11, fontWeight: "700", textTransform: "uppercase", letterSpacing: 1.2 },
    big: { color: t.text, fontFamily: t.display, fontSize: 32, fontWeight: "700" },
    toolbar: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
    button: { borderWidth: 1, borderColor: t.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: t.card },
    buttonOn: { backgroundColor: t.accent, borderColor: t.accent },
    buttonText: { color: t.text, fontSize: 13, fontWeight: "600" },
    search: {
      backgroundColor: t.card, color: t.text, borderWidth: 1, borderColor: t.border, borderRadius: 12,
      paddingHorizontal: 14, paddingVertical: 10, fontSize: 15,
    },
    sideTitle: { color: t.text, fontFamily: t.display, fontSize: 16, fontWeight: "700" },
    sideLabel: { color: t.text, fontWeight: "600", fontSize: 13, marginTop: 4 },
    wrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
    divider: { height: StyleSheet.hairlineWidth, backgroundColor: t.border, marginVertical: 4 },
    stepper: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 },
    step: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderColor: t.border, alignItems: "center", justifyContent: "center" },
    stepText: { color: t.text, fontFamily: t.display, fontSize: 16, fontWeight: "700" },
  });
