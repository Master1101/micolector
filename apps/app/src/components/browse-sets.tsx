// Vista para explorar en Buscar sin texto: primero los juegos y, al elegir uno, todos sus sets con su imagen.
// Cada set abre su página (/set/[id]).
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Link } from "expo-router";
import { Image } from "expo-image";
import { ChangeBadge } from "@/components/chip";
import { SetBanner } from "@/components/set-banner";
import { api, imageSrc, type Game, type GameSet } from "@/lib/api";
import { useMoney } from "@/lib/currency";
import { type Theme } from "@/theme";
import { locale, tr, trn } from "@/lib/i18n";
import { setPath } from "@/lib/slug";

/** En web, Pressable también avisa si el mouse está encima. */
const hovered = (st: object) => !!(st as { hovered?: boolean }).hovered;

/** Columnas y ancho de mosaico para un ancho disponible. */
function grid(inner: number, min: number, max: number) {
  const cols = Math.max(2, Math.min(max, Math.floor(inner / min)));
  return { cols, width: Math.floor((inner - 10 * (cols - 1)) / cols) };
}

/**
 * Abanico de 3 cartas del juego. La API manda hasta 8 candidatas: si una no carga (TCGplayer aún sin foto)
 * o sale cuadrada (caja o sellado), se cambia por la siguiente.
 */
/**
 * Nombre corto para poner grande sobre el abanico: sin "Card Game"/"TCG" ni subtítulo tras ":".
 * Las versiones japonesas se marcan aparte con la etiqueta JP.
 */
export function gameLabel(name: string) {
  const jp = /\((Jap[oó]n|Japan)\)/i.test(name);
  const base = name
    .replace(/\((Jap[oó]n|Japan)\)/i, "")
    .replace(/:.*$/, "")
    .replace(/\b(Trading Card Game|Card Game|TCG|CCG)\b/gi, "")
    .replace(/^Dragon Ball Super (?=Fusion World)/i, "Dragon Ball ")
    .replace(/\s+/g, " ")
    .trim();
  return { text: base || name, jp };
}

/** Nombres largos más chicos (y hasta 2 renglones) para que quepan sin cortarse. */
const labelSize = (text: string) => (text.length <= 12 ? 22 : text.length <= 18 ? 19 : 16);

// Degradado oscuro abajo del abanico para que el nombre se lea encima de cualquier carta.
const scrimBg = "linear-gradient(180deg, rgba(8,6,20,0) 0%, rgba(8,6,20,0.55) 45%, rgba(8,6,20,0.92) 100%)";
const scrim = (Platform.OS === "web"
  ? { backgroundImage: scrimBg }
  : { experimental_backgroundImage: scrimBg }) as object;

function GameFan({ t, urls, name }: { t: Theme; urls: string[]; name: string }) {
  const s = styles(t);
  const [bad, setBad] = useState<Set<string>>(() => new Set());
  const drop = (url: string) => setBad((b) => (b.has(url) ? b : new Set(b).add(url)));
  const shown = urls.filter((u) => !bad.has(u)).slice(0, 3);
  const mid = (shown.length - 1) / 2;
  const label = gameLabel(name);
  return (
    <View style={s.fan}>
      {shown.map((url, i) => (
        <Image
          key={url}
          source={imageSrc(url)}
          contentFit="cover"
          onError={() => drop(url)}
          onLoad={(e) => { const { width, height } = e.source; if (width && height && width / height > 0.85) drop(url); }}
          style={[
            s.fanCard,
            { zIndex: i === Math.round(mid) ? 3 : 1, transform: [{ translateX: (i - mid) * 34 }, { rotate: `${(i - mid) * 9}deg` }] },
          ]}
        />
      ))}
      <View style={[s.scrim, scrim]} pointerEvents="none">
        <Text style={[s.fanLabel, { fontSize: labelSize(label.text) }]} numberOfLines={2}>{label.text}</Text>
      </View>
      {label.jp && <Text style={s.jpTag}>JP</Text>}
    </View>
  );
}

export function GamesGrid({ t, games, inner, onPick, failed }: { t: Theme; games: Game[]; inner: number; onPick: (id: number) => void; failed?: boolean }) {
  const s = styles(t);
  const { width } = grid(inner, 200, 4);
  if (!games.length) return failed ? null : <ActivityIndicator style={{ margin: 24 }} color={t.accent} />;
  return (
    <View style={s.wrap}>
      {games.map((g) => (
        <Pressable
          key={g.id}
          onPress={() => onPick(g.id)}
          style={(st) => [s.gameTile, { width }, hovered(st) && s.hover]}
          accessibilityRole="button"
          accessibilityLabel={tr("{name}, {v} sets", { name: g.name, v: g.sets ?? 0 })}
        >
          <GameFan t={t} urls={g.images ?? []} name={g.name} />
          <Text style={s.gameName} numberOfLines={2}>{g.name}</Text>
          <Text style={s.muted}>{tr("{v} sets · {products} productos", { v: g.sets ?? 0, products: g.products.toLocaleString(locale()) })}</Text>
        </Pressable>
      ))}
    </View>
  );
}

// Los sets de un juego no cambian en la semana: se guardan mientras la app esté abierta.
const cache = new Map<number, GameSet[]>();

export function GameSets({ t, game, gameName, inner, onBack }: {
  t: Theme; game: number; gameName?: string; inner: number; onBack: () => void;
}) {
  const s = styles(t);
  const money = useMoney();
  const [sets, setSets] = useState<GameSet[] | null>(cache.get(game) ?? null);
  const [error, setError] = useState(false);
  const [filter, setFilter] = useState("");
  const { width } = grid(inner, 160, 5);

  useEffect(() => {
    setFilter("");
    if (cache.has(game)) { setSets(cache.get(game)!); return; }
    setSets(null);
    setError(false);
    let live = true;
    api.gameSets(game)
      .then((r) => { cache.set(game, r); if (live) setSets(r); })
      .catch(() => live && setError(true));
    return () => { live = false; };
  }, [game]);

  // Agrupados por año de salida, del más nuevo al más viejo.
  const groups = useMemo(() => {
    const words = filter.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/\s+/).filter(Boolean);
    const out: { year: string; sets: GameSet[] }[] = [];
    for (const x of sets ?? []) {
      const doc = `${x.name} ${x.code ?? ""}`.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
      if (!words.every((w) => doc.includes(w))) continue;
      const year = x.published_on?.slice(0, 4) ?? tr("Sin fecha");
      if (out.at(-1)?.year !== year) out.push({ year, sets: [] });
      out.at(-1)!.sets.push(x);
    }
    return out;
  }, [sets, filter]);

  return (
    <View style={{ gap: 12 }}>
      <View style={s.headRow}>
        <Pressable onPress={onBack} hitSlop={8}><Text style={s.link}>{tr("‹ Todos los juegos")}</Text></Pressable>
      </View>
      <View style={s.headRow}>
        <Text style={s.h2}>{tr("Sets de {v}{v2}", { v: gameName ?? tr("este juego"), v2: sets ? ` (${sets.length})` : "" })}</Text>
        <TextInput
          style={s.filter}
          placeholder={tr("Filtrar sets…")}
          placeholderTextColor={t.muted}
          value={filter}
          onChangeText={setFilter}
          autoCorrect={false}
        />
      </View>
      {error && <Text style={{ color: t.down }}>{tr("No se pudieron cargar los sets.")}</Text>}
      {!sets && !error && <ActivityIndicator style={{ margin: 24 }} color={t.accent} />}
      {sets && !groups.length && <Text style={s.empty}>{tr("Ningún set coincide con “{v}”.", { v: filter.trim() })}</Text>}
      {groups.map((g) => (
        <View key={g.year} style={{ gap: 8 }}>
          <Text style={s.year}>{g.year}</Text>
          <View style={s.wrap}>
            {g.sets.map((x) => (
              <Link key={x.id} href={setPath(x)} asChild>
                <Pressable style={StyleSheet.flatten([s.setTile, { width }])}>
                  <SetBanner t={t} banner={x.banner_url} fan={x.fan} fallback={x.image_url} code={x.code ?? x.name.slice(0, 3)} codeSize={22} style={s.setImageBox} />
                  <Text style={s.setName} numberOfLines={2}>{x.name}</Text>
                  <Text style={s.small} numberOfLines={1}>
                    {[x.code, x.published_on ? fecha(x.published_on) : null, x.cards ? trn(x.cards, "{n} carta", "{n} cartas") : trn(x.products, "{n} producto", "{n} productos")]
                      .filter(Boolean).join(" · ")}
                  </Text>
                  {x.value != null && (
                    <View style={s.valueRow}>
                      <Text style={s.value}>{money(x.value)}</Text>
                      <ChangeBadge t={t} value={x.change_pct} />
                    </View>
                  )}
                </Pressable>
              </Link>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

function fecha(iso: string) {
  return new Date(iso.slice(0, 7) + "-15T12:00:00Z").toLocaleDateString(locale(), { month: "short", year: "numeric", timeZone: "UTC" }).replace(".", "");
}

const styles = (t: Theme) =>
  StyleSheet.create({
    wrap: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
    hover: { borderColor: t.accent },
    gameTile: {
      backgroundColor: t.card, borderColor: t.border, borderWidth: 1, borderRadius: 14,
      padding: 12, gap: 4, overflow: "hidden",
    },
    fan: {
      height: 132, marginBottom: 6, borderRadius: 10, backgroundColor: t.raised,
      alignItems: "center", justifyContent: "center", overflow: "hidden",
    },
    fanCard: { position: "absolute", width: 74, height: 103, borderRadius: 5 },
    // Mismo alto de abanico: el nombre va encima de la parte de abajo de las cartas.
    scrim: {
      position: "absolute", left: 0, right: 0, bottom: 0, height: 62, zIndex: 5,
      justifyContent: "flex-end", paddingHorizontal: 10, paddingBottom: 8,
    },
    fanLabel: {
      color: "#fff", fontFamily: t.display, fontWeight: "800", textAlign: "center", 
      textTransform: "uppercase", letterSpacing: 0.6,
      textShadowColor: "rgba(0,0,0,0.85)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6,
    },
    jpTag: {
      position: "absolute", top: 8, right: 8, zIndex: 6, overflow: "hidden",
      backgroundColor: "#BC002D", color: "#fff", fontSize: 11, fontWeight: "800",
      paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, letterSpacing: 0.5,
    },
    gameName: { color: t.text, fontFamily: t.display, fontSize: 15, fontWeight: "700" },
    muted: { color: t.muted, fontSize: 12 },
    small: { color: t.muted, fontSize: 11 },
    link: { color: t.accent, fontSize: 13 },
    headRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" },
    h2: { color: t.text, fontFamily: t.display, fontSize: 17, fontWeight: "700" },
    filter: {
      minWidth: 180, flexGrow: 1, maxWidth: 320, backgroundColor: t.card, color: t.text,
      borderWidth: 1, borderColor: t.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14,
    },
    year: { color: t.muted, fontSize: 12, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.8 },
    setTile: { backgroundColor: t.card, borderColor: t.border, borderWidth: 1, borderRadius: 12, padding: 8, gap: 3 },
    // Las portadas de TCGplayer son 3:2.
    setImageBox: { width: "100%", aspectRatio: 3 / 2, borderRadius: 8, marginBottom: 4 },
    code: { color: t.accent, fontFamily: t.display, fontSize: 22, fontWeight: "700" },
    setName: { color: t.text, fontSize: 13, fontWeight: "600", minHeight: 34 },
    valueRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 4, flexWrap: "wrap" },
    value: { color: t.text, fontSize: 13, fontWeight: "700" },
    empty: { color: t.muted, textAlign: "center", marginTop: 12 },
  });
