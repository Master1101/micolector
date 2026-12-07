// Buscador reutilizable: pestaña Buscar, búsqueda desde Explorar y página de un set (fijo).
// Busca cartas y producto sellado, sugiere sets, muestra lista o cuadrícula y permite elegir varias para el portafolio.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { useContentWidth } from "@/lib/layout";
import { Link, useRouter } from "expo-router";
import { Chip } from "@/components/chip";
import { GameChips } from "@/components/game-chips";
import { ChipRail } from "@/components/chip-rail";
import { AuthPrompt } from "@/components/auth-prompt";
import { FilterPanel } from "@/components/filter-panel";
import { GameSets, GamesGrid } from "@/components/browse-sets";
import {
  ProductRow, ProductTile, readViewMode, saveViewMode, useGridColumns, ViewToggle, type ViewMode,
} from "@/components/product-views";
import { SetBanner } from "@/components/set-banner";
import { api, PAGE_SIZE, type Game, type Kind, type SearchFilters, type SearchResult, type SetHit, type Sort } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { refreshPortfolios, usePortfolios } from "@/lib/portfolios";
import { TargetButton } from "@/components/portfolio-picker";
import { useMoney } from "@/lib/currency";
import { WideItems, WidePage, WIDE, useWideGrid } from "@/components/wide-layout";
import { PAGE_MAX, useTheme, type Theme, holoFill, sheetStyle } from "@/theme";
import { pressed } from "@/lib/a11y";
import { tr, trn } from "@/lib/i18n";
import { cardPath, setPath } from "@/lib/slug";

const SORT_OPTIONS: { value: Sort; label: string; needsText?: boolean; setOnly?: boolean }[] = [
  { value: "relevance", label: tr("Relevancia"), needsText: true },
  { value: "number", label: tr("Número"), setOnly: true },
  { value: "price_desc", label: tr("Precio: más alto") },
  { value: "price_asc", label: tr("Precio: más bajo") },
  { value: "change_desc", label: tr("Más subieron") },
  { value: "change_asc", label: tr("Más bajaron") },
  { value: "newest", label: tr("Más nuevas") },
  { value: "name", label: tr("Nombre A-Z") },
];

const KINDS: { value: Kind; label: string }[] = [
  { value: "all", label: tr("Todo") },
  { value: "cards", label: tr("Cartas") },
  { value: "sealed", label: tr("Sellado") },
];


/** Cuántos filtros extra (del panel) están activos. */
function activeExtras(f: SearchFilters, locked: boolean) {
  return [f.rarity, locked ? undefined : f.set, f.variant, f.min, f.max].filter((v) => v !== undefined).length;
}

export function CardSearch({
  locked, top, autoFocus, onCancel, initialQ, initialGame, defaultKind, initialMode = "sets",
}: {
  /** Qué se ve al abrir sin texto: sets del juego o sus cartas ("Precios de Pokémon" abre en cartas). */
  initialMode?: "sets" | "cards";
  /** Tipo inicial sin texto (p. ej. "all" en un set que solo tiene producto sellado). */
  defaultKind?: Kind;
  initialQ?: string;
  initialGame?: number;
  /** Búsqueda dentro de un set: sin selector de juego ni de set, orden por número. */
  locked?: { game: number; set: number };
  /** Se muestra arriba de la caja de búsqueda (encabezado del set). */
  top?: ReactNode;
  autoFocus?: boolean;
  /** Si existe, aparece "Cancelar" junto a la caja (búsqueda abierta desde Explorar). */
  onCancel?: () => void;
}) {
  const t = useTheme();
  const s = useMemo(() => styles(t), [t]);
  const money = useMoney();
  const router = useRouter();
  const { user } = useAuth();
  const { width } = useWindowDimensions();
  const contentWidth = useContentWidth();
  // En pantallas anchas los filtros viven en una barra a la derecha, siempre visibles.
  const wide = width >= WIDE;
  const narrowGrid = useGridColumns();
  const wideGrid = useWideGrid();
  const { cols, tileWidth } = wide ? wideGrid : narrowGrid;
  const [q, setQ] = useState(initialQ ?? "");
  const [games, setGames] = useState<Game[]>([]);
  const base: SearchFilters = locked ? { game: locked.game, set: locked.set } : {};
  const [filters, setFilters] = useState<SearchFilters>(initialGame ? { ...base, game: initialGame } : base);
  const [askAccount, setAskAccount] = useState(false);
  // Sin texto, Buscar abre en "Sets" (juegos y luego sus sets); "Cartas" lista cartas con filtros y orden.
  const [mode, setMode] = useState<"sets" | "cards">(initialMode);
  const [setHits, setSetHits] = useState<SetHit[]>([]);
  // Solo 3 sets a la vista para que las cartas aparezcan sin bajar tanto.
  const [allSets, setAllSets] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<ViewMode>(readViewMode);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Map<number, SearchResult>>(new Map());
  const [notice, setNotice] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const { list: portfolios, target } = usePortfolios();
  const request = useRef(0);

  const [gamesTry, setGamesTry] = useState(0);
  const [gamesFailed, setGamesFailed] = useState(false);
  useEffect(() => {
    if (locked) return;
    setGamesFailed(false);
    api.games().then(setGames).catch(() => setGamesFailed(true));
  }, [locked, gamesTry]);

  const term = q.trim().length >= 2 ? q.trim() : undefined;
  // Sin texto, "Relevancia" no aplica: siempre abre de mayor a menor precio (Ogar).
  const fallback: Sort = "price_desc";
  const sort: Sort = filters.sort && (filters.sort !== "relevance" || term) ? filters.sort : term ? "relevance" : fallback;
  // Sin tipo elegido: con texto se busca todo (cartas y sellado); sin texto, solo cartas.
  const kind: Kind = filters.kind ?? (term ? "all" : defaultKind ?? "cards");
  const query = useMemo<SearchFilters>(() => ({ ...filters, q: term, sort, kind }), [filters, term, sort, kind]);
  const browsing = !locked && !term && mode === "sets";
  // Ancho útil de la lista para los mosaicos de juegos y sets (sin barra de filtros mientras se ven sets).
  const inner = Math.min(contentWidth, wide ? PAGE_MAX : 900) - 32;

  // Cambiar tipo, orden u otro filtro es pedir cartas: se sale de la vista de sets.
  const update = (patch: Partial<SearchFilters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    if (Object.keys(patch).some((k) => k !== "game")) setMode("cards");
  };
  const changeGame = (game?: number) => setFilters((f) => ({ ...f, game, set: undefined, rarity: undefined, variant: undefined }));
  const changeView = (v: ViewMode) => { setView(v); saveViewMode(v); };

  // Sets que coinciden con el texto: se sugieren arriba para abrir su página.
  useEffect(() => {
    if (locked || !term || kind === "sealed") { setSetHits([]); return; }
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      api.sets(term, filters.game, ctrl.signal).then(setSetHits).catch(() => {});
    }, 250);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [locked, term, filters.game, kind]);

  // Búsqueda con pequeño retraso mientras se escribe; cada cambio reinicia la lista.
  useEffect(() => {
    const id = ++request.current;
    if (browsing) { setResults([]); setHasMore(false); setLoading(false); return; }
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      api
        .search(query, 0, ctrl.signal)
        .then((r) => {
          if (id !== request.current) return;
          setResults(r);
          setHasMore(r.length === PAGE_SIZE);
          setError(null);
        })
        .catch((e) => { if (e.name !== "AbortError") setError(tr("Error al buscar. Intenta de nuevo.")); })
        .finally(() => { if (id === request.current) setLoading(false); });
    }, 250);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [query, browsing]);

  const loadMore = useCallback(() => {
    if (loading || !hasMore) return;
    const id = request.current;
    setLoading(true);
    api
      .search(query, results.length)
      .then((r) => {
        if (id !== request.current) return;
        setResults((prev) => [...prev, ...r]);
        setHasMore(r.length === PAGE_SIZE);
      })
      .catch(() => setError(tr("Error al cargar más.")))
      .finally(() => setLoading(false));
  }, [loading, hasMore, query, results.length]);

  const toggle = (item: SearchResult) => {
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(item.id)) next.delete(item.id);
      else next.set(item.id, item);
      return next;
    });
  };
  const startSelecting = (item?: SearchResult) => {
    // Sin cuenta no tiene caso elegir: se avisa de inmediato con acceso para crearla.
    if (!user) {
      setAskAccount(true);
      return;
    }
    setSelecting(true);
    setNotice(null);
    if (item) toggle(item);
  };
  const stopSelecting = () => { setSelecting(false); setSelected(new Map()); };
  // "Seleccionar todas" toma lo que está cargado en la lista (con los filtros de ahora).
  const allPicked = results.length > 0 && results.every((r) => selected.has(r.id));
  const selectAll = () => setSelected((prev) => { const next = new Map(prev); results.forEach((r) => next.set(r.id, r)); return next; });
  const clearPicked = () => setSelected(new Map());

  const addSelected = async () => {
    if (!user) {
      setAskAccount(true);
      return;
    }
    setAdding(true);
    try {
      const items = [...selected.values()].map((r) => ({ product_id: r.id, sub_type: r.sub_type ?? undefined }));
      const dest = target;
      await api.addToPortfolio(items, dest?.id);
      refreshPortfolios();
      setNotice(trn(items.length, "Se agregó {n} a {dest}.", "Se agregaron {n} a {dest}.", { dest: dest && (portfolios?.length ?? 0) > 1 ? dest.name : tr("tu portafolio") }));
      stopSelecting();
    } catch (e) {
      setNotice((e as Error).message || tr("No se pudo agregar."));
    } finally {
      setAdding(false);
    }
  };

  const extras = activeExtras(filters, !!locked);
  const title = term || locked || browsing ? null : SORT_OPTIONS.find((o) => o.value === sort)?.label;

  const kindChips = KINDS.map((k) => (
    <Chip key={k.value} t={t} label={k.label} active={kind === k.value} onPress={() => update({ kind: k.value })} />
  ));
  const sortChips = SORT_OPTIONS.filter((o) => (!o.needsText || term) && (!o.setOnly || locked)).map((o) => (
    <Chip key={o.value} t={t} label={o.label} active={sort === o.value} onPress={() => update({ sort: o.value })} />
  ));
  const canClear = extras > 0 || (!locked && !!filters.game);
  const clearButton = (
    <Pressable onPress={() => setFilters({ ...base, kind: filters.kind, sort: filters.sort })}>
      <Text style={s.link}>{tr("Limpiar filtros")}</Text>
    </Pressable>
  );

  const sidebar = wide && !browsing ? (
    <>
      <View style={s.sideHead}>
        <Text style={s.sideTitle}>{tr("Filtros{v}", { v: extras ? ` (${extras})` : "" })}</Text>
        {canClear && clearButton}
      </View>
      <Text style={s.sideLabel}>{tr("Tipo")}</Text>
      <View style={s.wrapChips}>{kindChips}</View>
      <Text style={s.sideLabel}>{tr("Ordenar")}</Text>
      <View style={s.wrapChips}>{sortChips}</View>
      <View style={s.divider} />
      <FilterPanel t={t} filters={filters} onChange={update} lockedSet={!!locked} sidebar />
    </>
  ) : null;

  const header = (
    <View style={s.header}>
      {top}
      <View style={s.searchRow}>
        <TextInput
          style={s.input}
          placeholder={locked ? tr("Busca en este set por nombre o número…") : width < 600 ? tr("Busca cartas, sets o sellado…") : tr("Busca cartas, sets o sellado: Charizard ex, 151, booster box…")}
          placeholderTextColor={t.muted}
          value={q}
          onChangeText={setQ}
          autoCorrect={false}
          autoFocus={autoFocus}
          returnKeyType="search"
        />
        {onCancel && (
          <Pressable onPress={onCancel} hitSlop={8}>
            <Text style={s.link}>{tr("Cancelar")}</Text>
          </Pressable>
        )}
      </View>
      {!locked && (
        // Juegos por popularidad en varias filas; en celular, lo que pase de 3 filas va en "Más juegos ▾".
        <GameChips t={t} games={games} active={filters.game} onPick={changeGame} />
      )}
      {!locked && !term && (
        <View style={s.modeRow}>
          {(["sets", "cards"] as const).map((m) => (
            <Pressable
              key={m}
              onPress={() => setMode(m)}
              style={[s.modeButton, mode === m && s.modeOn]}
              accessibilityRole="button"
              {...pressed(mode === m)}
            >
              <Text style={[s.modeText, mode === m && { color: t.accentText }]}>{m === "sets" ? tr("Juegos y sets") : tr("Cartas")}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {!wide && !browsing && <ChipRail t={t} label={tr("Tipo:")}>{kindChips}</ChipRail>}
      {!wide && !browsing && <ChipRail t={t} label={tr("Ordenar:")}>{sortChips}</ChipRail>}
      {!browsing && <View style={s.toolbar}>
        {!wide && (
          <Pressable onPress={() => setShowFilters((v) => !v)} style={s.filterButton}>
            <Text style={s.filterButtonText}>
              {showFilters ? tr("Ocultar filtros") : tr("Más filtros")}{extras ? ` (${extras})` : ""}
            </Text>
          </Pressable>
        )}
        <Pressable onPress={() => (selecting ? stopSelecting() : startSelecting())} style={[s.filterButton, selecting && s.filterButtonOn]}>
          <Text style={[s.filterButtonText, selecting && { color: t.accentText }]}>{selecting ? tr("✕ Cancelar selección") : tr("＋ Seleccionar para portafolio")}</Text>
        </Pressable>
        {!wide && canClear && clearButton}
        <View style={{ flex: 1 }} />
        <ViewToggle t={t} view={view} onChange={changeView} />
      </View>}
      {!wide && showFilters && <FilterPanel t={t} filters={filters} onChange={update} lockedSet={!!locked} />}
      {selecting && <Text style={s.muted}>{tr("Toca las cartas o productos que quieras agregar a tu portafolio.")}</Text>}
      {notice && (
        <View style={s.notice}>
          <Text style={{ color: t.text, flex: 1 }}>{notice}</Text>
          <Pressable onPress={() => router.push("/portafolio")}><Text style={s.link}>{tr("Ver portafolio")}</Text></Pressable>
          <Pressable onPress={() => setNotice(null)}><Text style={s.link}>{tr("Cerrar")}</Text></Pressable>
        </View>
      )}
      {error && <Text style={s.error}>{error}</Text>}
      {gamesFailed && (
        <Pressable onPress={() => setGamesTry((n) => n + 1)} accessibilityRole="button">
          <Text style={s.error}>{tr("No se pudo conectar con el servidor.")} <Text style={{ textDecorationLine: "underline" }}>{tr("Reintentar")}</Text></Text>
        </Pressable>
      )}
      {setHits.length > 0 && (
        <View style={s.setBox}>
          <Text style={s.setBoxTitle}>{tr("Sets")}</Text>
          {(allSets ? setHits : setHits.slice(0, 3)).map((x) => (
            <Link key={x.id} href={setPath(x)} asChild>
              <Pressable style={s.setRow}>
                <SetBanner t={t} banner={x.banner_url} code={x.code ?? undefined} codeSize={10} style={s.setThumb} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.name} numberOfLines={1}>{x.name}</Text>
                  <Text style={s.muted} numberOfLines={1}>
                    {x.game_name} · {trn(x.products, "{n} producto", "{n} productos")}{x.published_on ? ` · ${x.published_on.slice(0, 4)}` : ""}
                  </Text>
                </View>
                <Text style={s.link}>{tr("Ver set ›")}</Text>
              </Pressable>
            </Link>
          ))}
          {setHits.length > 3 && (
            <Pressable onPress={() => setAllSets((v) => !v)} style={{ paddingTop: 6 }}>
              <Text style={s.link}>{allSets ? tr("Ver menos sets") : tr("Ver los {length} sets", { length: setHits.length })}</Text>
            </Pressable>
          )}
        </View>
      )}
      {term && setHits.length > 0 && <Text style={s.h2}>{kind === "cards" ? tr("Cartas") : tr("Cartas y productos")}</Text>}
      {browsing && (filters.game
        ? <GameSets t={t} game={filters.game} gameName={games.find((g) => g.id === filters.game)?.name} inner={inner} onBack={() => changeGame(undefined)} />
        : <GamesGrid t={t} games={games} failed={gamesFailed} inner={inner} onPick={(id) => changeGame(id)} />)}
      {title && <Text style={s.h2}>{title}{filters.game ? ` · ${games.find((g) => g.id === filters.game)?.name ?? ""}` : ""}</Text>}
    </View>
  );

  const itemProps = (item: SearchResult) => ({
    t,
    href: cardPath(item),
    image: item.image_url,
    title: item.name,
    line1: locked
      ? (item.number ? `#${item.number}` : item.is_card ? tr("Sin número") : tr("Producto sellado"))
      : `${item.set_name}${item.number ? ` · ${item.number}` : ""}`,
    line2: locked ? (item.rarity ?? "") : `${item.game_name}${item.rarity ? ` · ${item.rarity}` : item.is_card ? "" : tr(" · Sellado")}`,
    price: money(item.market),
    listed: !!item.listed,
    change: item.change_pct,
    note: item.sub_type && item.sub_type !== "Normal" ? item.sub_type : null,
    selecting,
    selected: selected.has(item.id),
    onToggle: () => toggle(item),
    onLongPress: () => (selecting ? toggle(item) : startSelecting(item)),
  });

  // Filtros que el usuario puso (no cuentan el orden ni el juego/set fijo de una página de set).
  const narrowed = (["rarity", "variant", "kind", "min", "max", ...(locked ? [] : ["game", "set"])] as const)
    .some((k) => filters[k as keyof SearchFilters] !== undefined && filters[k as keyof SearchFilters] !== "");
  const emptyText = loading || browsing ? undefined : (
    <View style={{ alignItems: "center", gap: 8, marginTop: 24, paddingHorizontal: 16 }}>
      <Text style={[s.empty, { marginTop: 0, color: t.text, fontWeight: "600" }]}>
        {term ? tr("Sin resultados para “{term}”", { term }) : tr("Sin resultados con estos filtros")}
      </Text>
      <Text style={[s.empty, { marginTop: 0, fontSize: 13 }]}>
        {term
          ? narrowed ? tr("Prueba sin filtros, con menos palabras o con el número de la carta.") : tr("Revisa cómo se escribe, prueba con menos palabras o con el número de la carta (ej. 025/165).")
          : tr("Prueba con otro rango de precio u otra rareza.")}
      </Text>
      {narrowed && (
        <Pressable onPress={() => setFilters(base)} accessibilityRole="button"
          style={{ borderWidth: 1, borderColor: t.border, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7, backgroundColor: t.card }}>
          <Text style={{ color: t.accent, fontWeight: "600", fontSize: 13 }}>{tr("Quitar filtros")}</Text>
        </Pressable>
      )}
    </View>
  );
  const spinner = loading ? <ActivityIndicator style={{ margin: 16 }} color={t.accent} /> : undefined;

  return (
    <View style={{ flex: 1 }}>
      <AuthPrompt t={t} visible={askAccount} onClose={() => setAskAccount(false)} />
      {wide ? (
        // Escritorio: buscador y encabezado a todo lo ancho; los filtros empiezan a la altura de las cartas.
        <WidePage t={t} header={header} sidebar={sidebar} onEndReached={loadMore} footer={<>{spinner}{selecting && <View style={{ height: 96 }} />}</>}>
          <WideItems
            items={results}
            grid={view === "grid"}
            empty={emptyText}
            render={(item) => view === "grid"
              ? <ProductTile key={item.id} {...itemProps(item)} width={tileWidth} />
              : <ProductRow key={item.id} {...itemProps(item)} />}
          />
        </WidePage>
      ) : (
      <View style={s.body}>
      <FlatList
        key={view === "grid" ? `grid-${cols}` : "list"}
        style={s.screen}
        data={results}
        numColumns={view === "grid" ? cols : 1}
        columnWrapperStyle={view === "grid" ? { gap: 8 } : undefined}
        keyExtractor={(r) => String(r.id)}
        contentContainerStyle={[s.list, selecting && { paddingBottom: 110 }]}
        ListHeaderComponent={header}
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        ListEmptyComponent={emptyText}
        ListFooterComponent={spinner}
        renderItem={({ item }) =>
          view === "grid" ? <ProductTile {...itemProps(item)} width={tileWidth} /> : <ProductRow {...itemProps(item)} />
        }
      />
      </View>
      )}
      {selecting && (
        <View style={s.bar}>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={{ color: t.text, fontWeight: "700" }}>
              {selected.size === 0 ? tr("Elige cartas") : trn(selected.size, "{n} seleccionada", "{n} seleccionadas")}
            </Text>
            <View style={{ flexDirection: "row", gap: 14, flexWrap: "wrap" }}>
              {results.length > 0 && (
                <Pressable onPress={allPicked ? clearPicked : selectAll} hitSlop={6}>
                  <Text style={s.link}>{allPicked ? tr("Ninguna") : tr("Todas")}</Text>
                </Pressable>
              )}
              <Pressable onPress={stopSelecting} hitSlop={6}><Text style={[s.link, { color: t.muted }]}>{tr("Cancelar")}</Text></Pressable>
            </View>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 }}>
            <TargetButton t={t} compact />
            <Pressable onPress={addSelected} disabled={adding || selected.size === 0} style={[s.primary, (adding || selected.size === 0) && { opacity: 0.45 }]}>
              <Text style={s.primaryText}>{adding ? tr("Agregando…") : (portfolios?.length ?? 0) > 1 ? tr("Agregar") : tr("Agregar al portafolio")}</Text>
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = (t: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: t.screen },
    body: { flex: 1, backgroundColor: t.screen },
    sideHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    sideTitle: { color: t.text, fontFamily: t.display, fontSize: 16, fontWeight: "700" },
    sideLabel: { color: t.text, fontWeight: "600", fontSize: 13, marginTop: 4 },
    wrapChips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
    divider: { height: StyleSheet.hairlineWidth, backgroundColor: t.border, marginVertical: 4 },
    header: { paddingVertical: 16, gap: 10 },
    searchRow: { flexDirection: "row", alignItems: "center", gap: 12 },
    input: {
      flex: 1,
      backgroundColor: t.card,
      color: t.text,
      borderWidth: 1,
      borderColor: t.border,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
      fontSize: 16,
    },
    chips: { gap: 8, alignItems: "center" },
    sortLabel: { color: t.muted, fontSize: 13 },
    modeRow: { flexDirection: "row", alignSelf: "flex-start", gap: 6, padding: 4, marginTop: 6, marginBottom: 2, borderWidth: 1, borderColor: t.border, borderRadius: 12, backgroundColor: t.card },
    modeButton: { paddingHorizontal: 18, paddingVertical: 8, borderRadius: 8 },
    modeOn: { ...holoFill() },
    modeText: { color: t.text, fontSize: 13, fontWeight: "600" },
    toolbar: { flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" },
    filterButton: { borderWidth: 1, borderColor: t.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: t.card },
    filterButtonOn: { backgroundColor: t.accent, borderColor: t.accent },
    filterButtonText: { color: t.text, fontSize: 13, fontWeight: "600" },
    link: { color: t.accent, fontSize: 13 },
    h2: { color: t.text, fontFamily: t.display, fontSize: 17, fontWeight: "700", marginTop: 4 },
    list: { paddingHorizontal: 16, paddingBottom: 32, gap: 8, maxWidth: 900, width: "100%", alignSelf: "center" },
    name: { color: t.text, fontSize: 15, fontWeight: "600" },
    muted: { color: t.muted, fontSize: 13 },
    error: { color: t.down },
    empty: { color: t.muted, textAlign: "center", marginTop: 24 },
    notice: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: t.accent, backgroundColor: t.card },
    setBox: { backgroundColor: t.card, borderColor: t.border, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, gap: 2 },
    setBoxTitle: { color: t.muted, fontSize: 12, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.5 },
    setThumb: { width: 54, aspectRatio: 3 / 2, borderRadius: 6 },
    setRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.border },
    bar: {
      position: "absolute", left: 16, right: 16, bottom: 16, maxWidth: 760, marginHorizontal: "auto",
      flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12,
      padding: 12, borderRadius: 14, borderWidth: 1, borderColor: t.accent, ...sheetStyle(t),
      shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 6,
    },
    primary: { ...holoFill(), borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10 },
    primaryText: { color: t.accentText, fontWeight: "700" },
  });
