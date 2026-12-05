// Portafolio: sin sesión muestra entrar / crear cuenta; con sesión, el valor total y las cartas guardadas.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Platform, Pressable, RefreshControl, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { Link, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { AreaChart, weekLabel } from "@/components/charts";
import { AlertsList } from "@/components/price-alerts";
import { SetProgressList } from "@/components/set-progress";
import { ChipRail } from "@/components/chip-rail";
import { Chip } from "@/components/chip";
import { ConfirmDialog, NameDialog, PortfolioPicker } from "@/components/portfolio-picker";
import {
  activeCount, applyPortfolioFilter, KindChips, PortfolioFilterPanel, SortChips, type PortfolioFilter,
} from "@/components/portfolio-filters";
import { WideItems, WidePage, WIDE, useWideGrid } from "@/components/wide-layout";
import { ProductRow, ProductTile, readViewMode, saveViewMode, useGridColumns, ViewToggle, type ViewMode } from "@/components/product-views";
import { api, pct, type Portfolio, type PortfolioHistory, type PortfolioItem, type PortfolioKey, type PortfolioSummary } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useMoney } from "@/lib/currency";
import { usePortfolios } from "@/lib/portfolios";
import { useTheme, type Theme, holoFill } from "@/theme";
import { usePageTitle } from "@/lib/page-title";

export default function PortfolioScreen() {
  usePageTitle("Mi portafolio");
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
        {mode === "login" && (
          <Link href={{ pathname: "/olvide", params: email ? { email } : {} }} style={[s.muted, { color: t.accent, fontSize: 13 }]}>¿Olvidaste tu contraseña?</Link>
        )}
        {mode === "register" && (
          <Text style={[s.muted, { fontSize: 12 }]}>
            Al crear tu cuenta aceptas los <Link href="/terminos" style={{ color: t.accent, textDecorationLine: "underline" }}>Términos de uso</Link> y el{" "}
            <Link href="/privacidad" style={{ color: t.accent, textDecorationLine: "underline" }}>Aviso de privacidad</Link>.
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
  const { width } = useWindowDimensions();
  // En pantallas anchas: valor y gráfica a la mitad, tus sets a la otra mitad, y filtros a la derecha de las cartas.
  const wide = width >= WIDE;
  const narrowGrid = useGridColumns();
  const wideGrid = useWideGrid();
  const { cols, tileWidth } = wide ? wideGrid : narrowGrid;
  const { list: portfolios, view: current, setView, refresh: refreshList } = usePortfolios();
  const [filter, setFilter] = useState<PortfolioFilter>({});
  const [showFilters, setShowFilters] = useState(false);
  const update = (p: Partial<PortfolioFilter>) => setFilter((f) => ({ ...f, ...p }));
  const [data, setData] = useState<Portfolio | null>(null);
  const [history, setHistory] = useState<PortfolioHistory | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [view, setViewMode] = useState<ViewMode>(readViewMode);
  // Modo selección: tocar marca/desmarca (se pinta de lavanda) y abajo aparecen mover, copiar y quitar.
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [dialog, setDialog] = useState<null | "new" | "rename" | "delete" | "move" | "copy" | "remove">(null);
  const [moveTo, setMoveTo] = useState<number | null>(null);
  const [loads, setLoads] = useState(0);
  const request = useRef(0);

  const several = (portfolios?.length ?? 0) > 1;
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [notice]);
  const active = current === "all" ? null : portfolios?.find((p) => p.id === current) ?? null;

  const load = useCallback(() => {
    const id = ++request.current;
    setRefreshing(true);
    setLoads((n) => n + 1);
    refreshList();
    api.portfolio(current)
      .then((d) => { if (id === request.current) { setData(d); setError(null); } })
      .catch((e) => { if (id === request.current) setError((e as Error).message); })
      .finally(() => { if (id === request.current) setRefreshing(false); });
    // La gráfica es extra: si falla, el resto del portafolio sigue funcionando.
    api.portfolioHistory(26, current).then((h) => { if (id === request.current) setHistory(h); }).catch(() => setHistory(null));
  }, [current, refreshList]);

  // Se recarga cada vez que se abre la pestaña (por si se agregaron cartas desde Buscar o una ficha) y al cambiar de portafolio.
  useFocusEffect(load);

  const switchTo = (key: PortfolioKey) => {
    if (key === current) return;
    setData(null);
    setHistory(null);
    setSelected(new Set());
    setSelecting(false);
    setNotice(null);
    setView(key);
  };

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

  const toggle = (id: number) => setSelected((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const startSelecting = (id?: number) => {
    setSelecting(true);
    setNotice(null);
    if (id) toggle(id);
  };
  const stopSelecting = () => { setSelecting(false); setSelected(new Set()); };
  const allShown = items.length > 0 && items.every((i) => selected.has(i.id));
  const selectAll = () => setSelected(allShown ? new Set() : new Set(items.map((i) => i.id)));
  const chosen = all.filter((i) => selected.has(i.id));
  const chosenPieces = chosen.reduce((a, i) => a + i.quantity, 0);
  const plural = (n: number) => (n === 1 ? "1 carta" : `${n} cartas`);

  const afterBulk = (msg: string) => {
    stopSelecting();
    setNotice(msg);
    load();
  };
  const moveOrCopy = async (target: PortfolioSummary, copy: boolean) => {
    try {
      await api.moveItems([...selected], target.id, copy);
      afterBulk(`${copy ? "Copiaste" : "Moviste"} ${plural(chosen.length)} a ${target.name}.`);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const title = current === "all"
    ? several ? "Valor de todos tus portafolios" : "Valor de tu portafolio"
    : `Valor de ${active?.name ?? "este portafolio"}`;

  // Selector de portafolio: "Todos" + uno por portafolio + crear. Con uno solo, solo se ofrece crear otro.
  const switcher = portfolios ? (
    <View style={{ gap: 8 }}>
      <ChipRail t={t}>
        {several && (
          <PortfolioChip t={t} label="Todos" sub={money(portfolios.reduce((a, p) => a + p.value, 0), { compact: true })}
            active={current === "all"} onPress={() => switchTo("all")} />
        )}
        {portfolios.map((p) => (
          <PortfolioChip key={p.id} t={t} label={p.name} sub={`${p.cards} · ${money(p.value, { compact: true })}`}
            active={current === p.id || (!several && current === "all")} onPress={() => switchTo(p.id)} />
        ))}
        <Pressable onPress={() => setDialog("new")} style={s.newChip} accessibilityLabel="Crear portafolio nuevo">
          <Text style={{ color: t.accent, fontWeight: "700", fontSize: 13 }}>＋ Nuevo portafolio</Text>
        </Pressable>
      </ChipRail>
      {active && (
        <View style={{ flexDirection: "row", gap: 16 }}>
          <Pressable onPress={() => setDialog("rename")}><Text style={s.smallLink}>Cambiar nombre</Text></Pressable>
          {several && <Pressable onPress={() => { setMoveTo(portfolios.find((p) => p.id !== active.id)?.id ?? null); setDialog("delete"); }}>
            <Text style={[s.smallLink, { color: t.down }]}>Borrar portafolio</Text>
          </Pressable>}
        </View>
      )}
    </View>
  ) : null;

  const summary = (
    <View style={[s.summary, wide && { flex: 1 }]}>
      <View style={[s.shine, holoFill()]} />
      <Text style={s.kicker} numberOfLines={1}>{title}</Text>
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
        <Pressable onPress={() => (selecting ? stopSelecting() : startSelecting())} style={[s.button, selecting && s.buttonOn]}>
          <Text style={[s.buttonText, selecting && { color: t.accentText }]}>{selecting ? "Terminar" : "Seleccionar"}</Text>
        </Pressable>
      )}
      {Platform.OS === "web" && !!data?.items.length && (
        <Pressable onPress={() => downloadCsv(all, active?.name)} style={s.button} accessibilityLabel="Descargar portafolio en CSV">
          <Text style={s.buttonText}>CSV</Text>
        </Pressable>
      )}
      <Pressable onPress={() => router.push("/lote")} style={s.button}><Text style={s.buttonText}>＋ En lote</Text></Pressable>
      <ViewToggle t={t} view={view} onChange={(v) => { setViewMode(v); saveViewMode(v); }} />
    </>
  );

  const count = data?.items.length ? (
    <Text style={s.muted}>
      {filtering ? `${items.length} de ${all.length} cartas y productos` : `${all.length} cartas y productos`}
    </Text>
  ) : null;

  const messages = (
    <>
      {error && <Text style={{ color: t.down }}>{error}</Text>}
      {selecting && (
        <Text style={s.hint}>
          Toca las cartas para elegirlas (se pintan de lavanda). Con − y + cambias cuántas tienes. Abajo: mover, copiar o quitar.
        </Text>
      )}
    </>
  );

  const header = wide ? (
    <View style={{ gap: 12, paddingVertical: 16 }}>
      {switcher}
      <View style={{ flexDirection: "row", gap: 16, alignItems: "stretch" }}>
        <View style={{ flex: 1.2, minWidth: 0 }}>{summary}</View>
        <View style={{ flex: 1, minWidth: 0 }}><SetProgressList t={t} refreshKey={loads} portfolio={current} panel /></View>
      </View>
      <AlertsList t={t} refreshKey={loads} hideEmpty />
      {!!data?.items.length && (
        <View style={s.toolbar}>
          <View style={{ flex: 1, minWidth: 240 }}>{search}</View>
          {buttons}
        </View>
      )}
      {messages}
      {count}
    </View>
  ) : (
    <View style={{ gap: 12, paddingVertical: 16 }}>
      {switcher}
      {summary}
      <AlertsList t={t} refreshKey={loads} hideEmpty />
      <SetProgressList t={t} refreshKey={loads} portfolio={current} />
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
      {messages}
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
      <Pressable onPress={() => changeQty(item, item.quantity - 1)} style={s.step} accessibilityLabel={item.quantity === 1 ? "Quitar del portafolio" : "Quitar uno"}>
        <Text style={[s.stepText, item.quantity === 1 && { color: t.down }]}>{item.quantity === 1 ? "✕" : "−"}</Text>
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
    // Viendo todos juntos, cada carta dice en qué portafolio está.
    line2: `${current === "all" && several ? `${item.portfolio_name} · ` : ""}${item.game_name} · ${item.sub_type}`,
    price: item.market == null ? "Sin precio" : money(item.market * item.quantity),
    listed: item.market != null && !!item.listed,
    change: item.change_pct,
    note: item.quantity > 1 && item.market != null ? `${item.quantity} × ${money(item.market)}` : null,
    selecting,
    selected: selected.has(item.id),
    onToggle: () => toggle(item.id),
    onLongPress: () => (selecting ? toggle(item.id) : startSelecting(item.id)),
    footer: selecting ? stepper(item) : undefined,
  });

  const empty = !data ? (
    <ActivityIndicator style={{ margin: 24 }} color={t.accent} />
  ) : all.length ? (
    <View style={{ alignItems: "center", gap: 10, marginTop: 24 }}>
      <Text style={s.muted}>Nada de tu portafolio coincide con estos filtros.</Text>
      {clearLink}
    </View>
  ) : active && several ? (
    <View style={{ alignItems: "center", gap: 10, marginTop: 24 }}>
      <Text style={s.muted}>{`${active.name} está vacío.`}</Text>
      <Text style={[s.muted, { textAlign: "center" }]}>En Buscar o Explorar, toca "Seleccionar", elige varias y agrégalas; o usa el botón de la ficha de cada carta.</Text>
      <Pressable onPress={() => router.push("/buscar")} style={s.primary}><Text style={s.primaryText}>Buscar cartas</Text></Pressable>
      <Pressable onPress={() => router.push("/lote")}><Text style={s.link}>o pega tu lista y agrégalas en lote</Text></Pressable>
    </View>
  ) : (
    // Primeros pasos para una cuenta nueva: qué hacer y dónde.
    <View style={{ alignItems: "center", gap: 14, marginTop: 24, paddingHorizontal: 8 }}>
      <Text style={{ color: t.text, fontSize: 20, fontFamily: t.display, textAlign: "center" }}>Bienvenido a tu portafolio</Text>
      <Text style={[s.muted, { textAlign: "center", maxWidth: 520 }]}>Así le sacas provecho en 3 pasos:</Text>
      <View style={{ gap: 10, width: "100%", maxWidth: 560 }}>
        {[
          { n: "1", title: "Agrega tus cartas", desc: "Búscalas por nombre, escanéalas con la cámara o pega tu lista completa.", go: "/buscar", label: "Buscar cartas" },
          { n: "2", title: "Pon alertas de precio", desc: "En la ficha de cualquier carta usa «Alerta de precio» y te avisamos cuando suba o baje a tu precio.", go: null, label: "" },
          { n: "3", title: "Mira cuánto vale", desc: "Los precios se actualizan cada lunes. Aquí verás el valor total y cómo cambia cada semana.", go: null, label: "" },
        ].map((step) => (
          <View key={step.n} style={{ flexDirection: "row", gap: 12, alignItems: "flex-start", backgroundColor: t.card, borderColor: t.border, borderWidth: 1, borderRadius: 12, padding: 14 }}>
            <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: t.accent, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ color: t.accentText, fontWeight: "700" }}>{step.n}</Text>
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={{ color: t.text, fontWeight: "700", fontSize: 15 }}>{step.title}</Text>
              <Text style={s.muted}>{step.desc}</Text>
            </View>
          </View>
        ))}
      </View>
      <Pressable onPress={() => router.push("/buscar")} style={s.primary}><Text style={s.primaryText}>Buscar cartas</Text></Pressable>
      <View style={{ flexDirection: "row", gap: 16, flexWrap: "wrap", justifyContent: "center" }}>
        <Pressable onPress={() => router.push("/escanear")}><Text style={s.link}>Escanear una carta</Text></Pressable>
        <Pressable onPress={() => router.push("/lote")}><Text style={s.link}>Pegar mi lista</Text></Pressable>
      </View>
    </View>
  );

  // Barra fija abajo mientras eliges: cuántas, todas/ninguna y qué hacer con ellas.
  // Al terminar algo (mover, copiar, quitar, crear) el aviso sale en el mismo lugar unos segundos.
  const bar = selecting ? (
    <View style={s.barWrap} pointerEvents="box-none"><View style={s.bar}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <Text style={{ color: t.text, fontWeight: "700", fontSize: 15 }}>
          {selected.size === 0 ? "Elige cartas" : `${selected.size} ${selected.size === 1 ? "seleccionada" : "seleccionadas"}`}
        </Text>
        <Pressable onPress={selectAll}><Text style={s.smallLink}>{allShown ? "Ninguna" : `Todas (${items.length})`}</Text></Pressable>
        <View style={{ flex: 1 }} />
        <Pressable onPress={stopSelecting} accessibilityLabel="Cancelar selección"><Text style={{ color: t.muted, fontSize: 13 }}>Cancelar</Text></Pressable>
      </View>
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        <BarButton t={t} label="Mover a…" disabled={!selected.size} onPress={() => setDialog("move")} />
        <BarButton t={t} label="Copiar a…" disabled={!selected.size} onPress={() => setDialog("copy")} />
        <BarButton t={t} label={selected.size ? `Quitar ${selected.size}` : "Quitar"} danger disabled={!selected.size} onPress={() => setDialog("remove")} />
      </View>
    </View></View>
  ) : notice ? (
    <View style={s.barWrap} pointerEvents="box-none">
      <View style={[s.bar, { flexDirection: "row", alignItems: "center", gap: 12 }]} accessibilityLiveRegion="polite">
        <Text style={{ color: t.text, flex: 1, fontWeight: "600" }}>{notice}</Text>
        <Pressable onPress={() => setNotice(null)} accessibilityLabel="Cerrar aviso" hitSlop={8}><Text style={{ color: t.muted }}>✕</Text></Pressable>
      </View>
    </View>
  ) : null;

  const dialogs = (
    <>
      <NameDialog
        t={t} visible={dialog === "new"} onClose={() => setDialog(null)} heading="Nuevo portafolio" action="Crear"
        onSubmit={async (name) => {
          const p = await api.createPortfolio(name);
          await refreshList();
          switchTo(p.id);
          setNotice(`Listo: ${p.name}. Desde Buscar, la ficha o el lote eliges a qué portafolio agregar.`);
        }}
      />
      <NameDialog
        t={t} visible={dialog === "rename"} onClose={() => setDialog(null)} heading="Cambiar nombre" action="Guardar"
        initial={active?.name ?? ""}
        onSubmit={async (name) => {
          if (!active) return;
          await api.renamePortfolio(active.id, name);
          await refreshList();
          load();
        }}
      />
      <ConfirmDialog
        t={t} visible={dialog === "delete"} onClose={() => setDialog(null)}
        heading={`¿Borrar ${active?.name ?? "este portafolio"}?`}
        message={active?.items
          ? moveTo ? "Sus cartas pasan al portafolio que elijas y este se borra." : `Se borra con sus ${active.cards} piezas. No se puede deshacer.`
          : "Está vacío. No se puede deshacer."}
        action={moveTo && active?.items ? "Pasar cartas y borrar" : "Borrar"}
        extra={active?.items ? (
          <View style={{ gap: 6 }}>
            <Text style={s.sideLabel}>¿Qué pasa con sus cartas?</Text>
            <View style={s.wrap}>
              {portfolios?.filter((p) => p.id !== active.id).map((p) => (
                <Chip key={p.id} t={t} label={`Pasar a ${p.name}`} active={moveTo === p.id} onPress={() => setMoveTo(p.id)} />
              ))}
              <Chip t={t} label="Borrarlas también" active={moveTo === null} onPress={() => setMoveTo(null)} />
            </View>
          </View>
        ) : undefined}
        onConfirm={async () => {
          if (!active) return;
          const name = active.name;
          await api.deletePortfolio(active.id, moveTo ?? undefined);
          switchTo(moveTo ?? "all");
          await refreshList();
          setNotice(`Se borró ${name}.`);
        }}
      />
      <PortfolioPicker
        t={t} visible={dialog === "move" || dialog === "copy"} onClose={() => setDialog(null)}
        heading={dialog === "copy" ? `Copiar ${plural(chosen.length)} a…` : `Mover ${plural(chosen.length)} a…`}
        message={dialog === "copy" ? "Quedan aquí y también en el otro portafolio." : "Salen de aquí y pasan al otro portafolio. Si ya estaban allá, se suman."}
        exclude={current === "all" ? null : current}
        onPick={(p) => moveOrCopy(p, dialog === "copy")}
      />
      <ConfirmDialog
        t={t} visible={dialog === "remove"} onClose={() => setDialog(null)}
        heading={`¿Quitar ${plural(chosen.length)}?`}
        message={`Se quitan ${chosenPieces} ${chosenPieces === 1 ? "pieza" : "piezas"} de ${current === "all" && several ? "tus portafolios" : active?.name ?? "tu portafolio"}. No se puede deshacer.`}
        action="Quitar"
        onConfirm={async () => {
          const r = await api.removeItems([...selected]);
          afterBulk(`Quitaste ${plural(r.removed)}.`);
        }}
      />
    </>
  );

  if (wide) {
    return (
      <View style={{ flex: 1 }}>
        <WidePage t={t} header={header} sidebar={sidebar} footer={selecting ? <View style={{ height: 120 }} /> : undefined}>
          <WideItems
            items={items}
            grid={view === "grid"}
            empty={empty}
            render={(item) => (view === "grid"
              ? <ProductTile key={item.id} {...props(item)} width={tileWidth} />
              : <ProductRow key={item.id} {...props(item)} />)}
          />
        </WidePage>
        {bar}
        {dialogs}
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <FlatList
        key={view === "grid" ? `grid-${cols}` : "list"}
        style={s.screen}
        contentContainerStyle={[s.list, selecting && { paddingBottom: 140 }]}
        data={items}
        extraData={[selecting, selected]}
        numColumns={view === "grid" ? cols : 1}
        columnWrapperStyle={view === "grid" ? { gap: 8 } : undefined}
        keyExtractor={(i) => String(i.id)}
        ListHeaderComponent={header}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
        ListEmptyComponent={empty}
        renderItem={({ item }) => (view === "grid" ? <ProductTile {...props(item)} width={tileWidth} /> : <ProductRow {...props(item)} />)}
      />
      {bar}
      {dialogs}
    </View>
  );
}

function PortfolioChip({ t, label, sub, active, onPress }: { t: Theme; label: string; sub: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      aria-selected={active}
      style={{
        paddingHorizontal: 14, paddingVertical: 7, borderRadius: 12, borderWidth: 1, maxWidth: 220,
        borderColor: active ? t.accent : t.border, backgroundColor: active ? t.accent : t.card,
      }}
    >
      <Text style={{ color: active ? t.accentText : t.text, fontWeight: "700", fontSize: 14 }} numberOfLines={1}>{label}</Text>
      <Text style={{ color: active ? t.accentText : t.muted, fontSize: 11, opacity: active ? 0.8 : 1 }} numberOfLines={1}>{sub}</Text>
    </Pressable>
  );
}

function BarButton({ t, label, onPress, danger, disabled }: { t: Theme; label: string; onPress: () => void; danger?: boolean; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      aria-disabled={disabled}
      style={[
        { flexGrow: 1, flexBasis: 90, alignItems: "center", borderRadius: 10, paddingVertical: 10, paddingHorizontal: 12, borderWidth: 1 },
        danger ? { backgroundColor: t.down, borderColor: t.down } : { backgroundColor: t.raised, borderColor: t.accent },
        disabled && { opacity: 0.4 },
      ]}
    >
      <Text style={{ color: danger ? "#1A0710" : t.text, fontWeight: "700", fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}

/** Descarga el portafolio como CSV (solo web). Precios en USD, como vienen de la API. */
function portfolioCsv(items: PortfolioItem[]) {
  const cell = (v: unknown) => {
    const x = v == null ? "" : String(v);
    return /[",\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x;
  };
  const head = ["Portafolio", "Nombre", "Juego", "Set", "Número", "Rareza", "Variante", "Cantidad", "Precio USD", "Total USD", "Cambio semanal %"];
  const rows = items.map((i) => [
    i.portfolio_name, i.name, i.game_name, i.set_name, i.number, i.rarity, i.sub_type, i.quantity,
    i.market?.toFixed(2), i.market == null ? null : (i.market * i.quantity).toFixed(2), i.change_pct?.toFixed(1),
  ]);
  return [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
}

function downloadCsv(items: PortfolioItem[], name?: string) {
  const blob = new Blob(["\ufeff" + portfolioCsv(items)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  const slug = name ? `-${name.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}` : "";
  a.download = `micolector-portafolio${slug}-${new Date().toISOString().slice(0, 10)}.csv`;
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
    summary: { backgroundColor: t.card, borderRadius: 18, borderWidth: 1, borderColor: t.borderStrong, padding: 16, paddingTop: 18, gap: 4, overflow: "hidden" },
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
    smallLink: { color: t.accent, fontSize: 13, fontWeight: "600" },
    hint: { color: t.text, fontSize: 13, backgroundColor: t.accentSoft, borderRadius: 10, padding: 10 },
    newChip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 12, borderWidth: 1, borderStyle: "dashed", borderColor: t.accent, justifyContent: "center" },
    barWrap: { position: "absolute", left: 12, right: 12, bottom: 12, alignItems: "center" },
    bar: {
      width: "100%", maxWidth: 760, gap: 10,
      padding: 12, borderRadius: 14, borderWidth: 1, borderColor: t.accent, backgroundColor: t.card,
      shadowColor: "#000", shadowOpacity: 0.35, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 8,
    },
  });
