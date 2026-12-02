// Buscador de cartas reutilizable: la pestaña Buscar (todos los sets) y la página de un set (fijo).
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Link } from "expo-router";
import { CardImage } from "@/components/card-image";
import { ChangeBadge, Chip } from "@/components/chip";
import { FilterPanel } from "@/components/filter-panel";
import { api, PAGE_SIZE, type Game, type SearchFilters, type SearchResult, type SetHit, type Sort } from "@/lib/api";
import { useMoney } from "@/lib/currency";
import { useTheme, type Theme } from "@/theme";

const SORT_OPTIONS: { value: Sort; label: string; needsText?: boolean; setOnly?: boolean }[] = [
  { value: "relevance", label: "Relevancia", needsText: true },
  { value: "number", label: "Número", setOnly: true },
  { value: "price_desc", label: "Precio: más alto" },
  { value: "price_asc", label: "Precio: más bajo" },
  { value: "change_desc", label: "Más subieron" },
  { value: "change_asc", label: "Más bajaron" },
  { value: "newest", label: "Más nuevas" },
  { value: "name", label: "Nombre A-Z" },
];

/** Cuántos filtros extra (del panel) están activos. */
function activeExtras(f: SearchFilters, locked: boolean) {
  return [f.rarity, locked ? undefined : f.set, f.variant, f.min, f.max].filter((v) => v !== undefined).length;
}

/**
 * Con `locked`, la búsqueda queda dentro de un set: sin selector de juego ni de set, y orden por número.
 * `top` se muestra arriba de la caja de búsqueda (encabezado del set).
 */
export function CardSearch({ locked, top }: { locked?: { game: number; set: number }; top?: ReactNode }) {
  const t = useTheme();
  const s = useMemo(() => styles(t), [t]);
  const money = useMoney();
  const [q, setQ] = useState("");
  const [games, setGames] = useState<Game[]>([]);
  const base: SearchFilters = locked ? { cardsOnly: true, game: locked.game, set: locked.set } : { cardsOnly: true };
  const [filters, setFilters] = useState<SearchFilters>(base);
  const [setHits, setSetHits] = useState<SetHit[]>([]);
  const [showFilters, setShowFilters] = useState(false);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0);

  useEffect(() => {
    if (locked) return;
    api.games().then(setGames).catch(() => setError("No se pudo conectar con el servidor."));
  }, [locked]);

  const term = q.trim().length >= 2 ? q.trim() : undefined;
  // Sin texto, "Relevancia" no aplica: se exploran las que más subieron (o por número dentro de un set).
  const fallback: Sort = locked ? "number" : "change_desc";
  const sort: Sort = filters.sort && (filters.sort !== "relevance" || term) ? filters.sort : term ? "relevance" : fallback;
  const query = useMemo<SearchFilters>(() => ({ ...filters, q: term, sort }), [filters, term, sort]);

  const update = (patch: Partial<SearchFilters>) => setFilters((f) => ({ ...f, ...patch }));
  const changeGame = (game?: number) => setFilters((f) => ({ ...f, game, set: undefined, rarity: undefined, variant: undefined }));

  // Sets que coinciden con el texto: se sugieren arriba para abrir su página.
  useEffect(() => {
    if (locked || !term) { setSetHits([]); return; }
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      api.sets(term, filters.game, ctrl.signal).then(setSetHits).catch(() => {});
    }, 250);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [locked, term, filters.game]);

  // Búsqueda con pequeño retraso mientras se escribe; cada cambio reinicia la lista.
  useEffect(() => {
    const id = ++request.current;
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
        .catch((e) => { if (e.name !== "AbortError") setError("Error al buscar. Intenta de nuevo."); })
        .finally(() => { if (id === request.current) setLoading(false); });
    }, 250);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [query]);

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
      .catch(() => setError("Error al cargar más."))
      .finally(() => setLoading(false));
  }, [loading, hasMore, query, results.length]);

  const extras = activeExtras(filters, !!locked);
  const title = term || locked ? null : SORT_OPTIONS.find((o) => o.value === sort)?.label;

  const header = (
    <View style={s.header}>
      {top}
      <TextInput
        style={s.input}
        placeholder={locked ? "Busca en este set por nombre o número…" : "Busca una carta o un set: Charizard ex, Luffy, 151…"}
        placeholderTextColor={t.muted}
        value={q}
        onChangeText={setQ}
        autoCorrect={false}
        returnKeyType="search"
      />
      {!locked && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
          <Chip t={t} label="Todos los juegos" active={!filters.game} onPress={() => changeGame(undefined)} />
          {games.map((g) => (
            <Chip key={g.id} t={t} label={g.name} active={filters.game === g.id} onPress={() => changeGame(g.id)} />
          ))}
        </ScrollView>
      )}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
        <Text style={s.sortLabel}>Ordenar:</Text>
        {SORT_OPTIONS.filter((o) => (!o.needsText || term) && (!o.setOnly || locked)).map((o) => (
          <Chip key={o.value} t={t} label={o.label} active={sort === o.value} onPress={() => update({ sort: o.value })} />
        ))}
      </ScrollView>
      <View style={s.toolbar}>
        <Pressable onPress={() => setShowFilters((v) => !v)} style={s.filterButton}>
          <Text style={s.filterButtonText}>
            {showFilters ? "Ocultar filtros" : "Más filtros"}{extras ? ` (${extras})` : ""}
          </Text>
        </Pressable>
        {(extras > 0 || (!locked && filters.game)) && (
          <Pressable onPress={() => setFilters({ ...base, cardsOnly: filters.cardsOnly, sort: filters.sort })}>
            <Text style={s.link}>Limpiar filtros</Text>
          </Pressable>
        )}
      </View>
      {showFilters && <FilterPanel t={t} filters={filters} onChange={update} lockedSet={!!locked} />}
      {error && <Text style={s.error}>{error}</Text>}
      {setHits.length > 0 && (
        <View style={s.setBox}>
          <Text style={s.setBoxTitle}>Sets</Text>
          {setHits.map((x) => (
            <Link key={x.id} href={`/set/${x.id}`} asChild>
              <Pressable style={s.setRow}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.name} numberOfLines={1}>{x.name}</Text>
                  <Text style={s.muted} numberOfLines={1}>
                    {x.game_name} · {x.products} productos{x.published_on ? ` · ${x.published_on.slice(0, 4)}` : ""}
                  </Text>
                </View>
                <Text style={s.link}>Ver set ›</Text>
              </Pressable>
            </Link>
          ))}
        </View>
      )}
      {term && setHits.length > 0 && <Text style={s.h2}>Cartas</Text>}
      {title && <Text style={s.h2}>{title}{filters.game ? ` · ${games.find((g) => g.id === filters.game)?.name ?? ""}` : ""}</Text>}
    </View>
  );

  return (
    <FlatList
      style={s.screen}
      data={results}
      keyExtractor={(r) => String(r.id)}
      contentContainerStyle={s.list}
      ListHeaderComponent={header}
      onEndReached={loadMore}
      onEndReachedThreshold={0.5}
      ListEmptyComponent={
        loading ? undefined : <Text style={s.empty}>{term ? `Sin resultados para “${term}”.` : "Sin resultados con estos filtros."}</Text>
      }
      ListFooterComponent={loading ? <ActivityIndicator style={{ margin: 16 }} color={t.accent} /> : undefined}
      renderItem={({ item }) => (
        <Link href={`/card/${item.id}`} asChild>
          <Pressable style={s.row}>
            <CardImage url={item.image_url} style={s.thumb} />
            <View style={{ flex: 1 }}>
              <Text style={s.name} numberOfLines={2}>{item.name}</Text>
              <Text style={s.muted} numberOfLines={1}>
                {locked ? (item.number ? `#${item.number}` : "Sin número") : `${item.set_name}${item.number ? ` · ${item.number}` : ""}`}
              </Text>
              <Text style={s.muted} numberOfLines={1}>
                {locked ? (item.rarity ?? "") : `${item.game_name}${item.rarity ? ` · ${item.rarity}` : ""}`}
              </Text>
            </View>
            <View style={s.priceCol}>
              <Text style={s.price}>{money(item.market)}</Text>
              <ChangeBadge t={t} value={item.change_pct} />
              {item.sub_type && item.sub_type !== "Normal" && <Text style={s.small}>{item.sub_type}</Text>}
            </View>
          </Pressable>
        </Link>
      )}
    />
  );
}

const styles = (t: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: t.bg },
    header: { paddingVertical: 16, gap: 10 },
    input: {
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
    toolbar: { flexDirection: "row", alignItems: "center", gap: 16 },
    filterButton: { borderWidth: 1, borderColor: t.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: t.card },
    filterButtonText: { color: t.text, fontSize: 13, fontWeight: "600" },
    link: { color: t.accent, fontSize: 13 },
    h2: { color: t.text, fontSize: 17, fontWeight: "700", marginTop: 4 },
    list: { paddingHorizontal: 16, paddingBottom: 32, gap: 8, maxWidth: 900, width: "100%", alignSelf: "center" },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      padding: 10,
      backgroundColor: t.card,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: t.border,
    },
    thumb: { width: 52, height: 72, borderRadius: 4 },
    name: { color: t.text, fontSize: 15, fontWeight: "600" },
    muted: { color: t.muted, fontSize: 13 },
    small: { color: t.muted, fontSize: 11 },
    priceCol: { alignItems: "flex-end", minWidth: 84, gap: 2 },
    price: { color: t.text, fontSize: 16, fontWeight: "700" },
    error: { color: t.down },
    empty: { color: t.muted, textAlign: "center", marginTop: 24 },
    setBox: { backgroundColor: t.card, borderColor: t.border, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, gap: 2 },
    setBoxTitle: { color: t.muted, fontSize: 12, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.5 },
    setRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.border },
  });
