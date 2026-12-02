import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { CardImage } from "@/components/card-image";
import { Link } from "expo-router";
import { api, money, type Game, type SearchResult } from "@/lib/api";
import { useTheme, type Theme } from "@/theme";

export default function SearchScreen() {
  const t = useTheme();
  const s = useMemo(() => styles(t), [t]);
  const [q, setQ] = useState("");
  const [games, setGames] = useState<Game[]>([]);
  const [game, setGame] = useState<number | undefined>();
  const [cardsOnly, setCardsOnly] = useState(true);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.games().then(setGames).catch(() => setError("No se pudo conectar con el servidor."));
  }, []);

  // Búsqueda con pequeño retraso mientras se escribe.
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setResults([]);
      return;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      api
        .search(term, { game, cardsOnly }, ctrl.signal)
        .then((r) => { setResults(r); setError(null); })
        .catch((e) => { if (e.name !== "AbortError") setError("Error al buscar. Intenta de nuevo."); })
        .finally(() => setLoading(false));
    }, 250);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [q, game, cardsOnly]);

  return (
    <View style={s.screen}>
      <View style={s.header}>
        <TextInput
          style={s.input}
          placeholder="Busca una carta: Charizard ex, Luffy, Black Lotus…"
          placeholderTextColor={t.muted}
          value={q}
          onChangeText={setQ}
          autoFocus
          autoCorrect={false}
          returnKeyType="search"
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
          <Chip t={t} label="Todos" active={!game} onPress={() => setGame(undefined)} />
          {games.map((g) => (
            <Chip key={g.id} t={t} label={g.name} active={game === g.id} onPress={() => setGame(g.id)} />
          ))}
        </ScrollView>
        <Pressable onPress={() => setCardsOnly((v) => !v)} style={s.toggle}>
          <View style={[s.box, cardsOnly && s.boxOn]} />
          <Text style={s.muted}>Solo cartas (ocultar sobres y cajas)</Text>
        </Pressable>
      </View>

      {error && <Text style={s.error}>{error}</Text>}
      {loading && <ActivityIndicator style={{ marginTop: 16 }} color={t.accent} />}

      <FlatList
        data={results}
        keyExtractor={(r) => String(r.id)}
        contentContainerStyle={s.list}
        ListEmptyComponent={
          !loading && q.trim().length >= 2 ? <Text style={s.empty}>Sin resultados para “{q.trim()}”.</Text> : undefined
        }
        renderItem={({ item }) => (
          <Link href={`/card/${item.id}`} asChild>
            <Pressable style={s.row}>
              <CardImage url={item.image_url} style={s.thumb} />
              <View style={{ flex: 1 }}>
                <Text style={s.name} numberOfLines={2}>{item.name}</Text>
                <Text style={s.muted} numberOfLines={1}>
                  {item.set_name}{item.number ? ` · ${item.number}` : ""}
                </Text>
                <Text style={s.muted} numberOfLines={1}>
                  {item.game_name}{item.rarity ? ` · ${item.rarity}` : ""}
                </Text>
              </View>
              <View style={s.priceCol}>
                <Text style={s.price}>{money(item.market)}</Text>
                {item.sub_type && item.sub_type !== "Normal" && <Text style={s.small}>{item.sub_type}</Text>}
              </View>
            </Pressable>
          </Link>
        )}
      />
    </View>
  );
}

function Chip({ t, label, active, onPress }: { t: Theme; label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: active ? t.accent : t.border,
        backgroundColor: active ? t.accent : t.card,
      }}
    >
      <Text style={{ color: active ? t.accentText : t.text, fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}

const styles = (t: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: t.bg },
    header: { padding: 16, gap: 10, maxWidth: 900, width: "100%", alignSelf: "center" },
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
    chips: { gap: 8 },
    toggle: { flexDirection: "row", alignItems: "center", gap: 8 },
    box: { width: 18, height: 18, borderRadius: 4, borderWidth: 1.5, borderColor: t.muted },
    boxOn: { backgroundColor: t.accent, borderColor: t.accent },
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
    priceCol: { alignItems: "flex-end", minWidth: 80 },
    price: { color: t.text, fontSize: 16, fontWeight: "700" },
    error: { color: t.down, paddingHorizontal: 16 },
    empty: { color: t.muted, textAlign: "center", marginTop: 24 },
  });
