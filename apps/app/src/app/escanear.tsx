// Escanear cartas: tomas o eliges una foto de una carta o de un lote (varias en cuadrícula). El texto se
// lee en tu propio dispositivo con PaddleOCR (gratis); cada título reconocido es una carta, y lo que no
// es carta (un post-it, la mesa) se ignora. Te mostramos la versión más parecida de cada una (por nombre,
// código y color del arte) y tú eliges o cambias antes de agregarlas al portafolio.
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Image, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { Stack, useRouter } from "expo-router";
import { CardImage } from "@/components/card-image";
import { ProductRow } from "@/components/product-views";
import { TargetButton } from "@/components/portfolio-picker";
import { api, proxiedImage, type ScanCandidate, type SearchResult } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useMoney } from "@/lib/currency";
import { refreshPortfolios, usePortfolios } from "@/lib/portfolios";
import type { RGBAImage } from "@/lib/ocr/paddle";
import { attachZoneCode, codeLines, codeQuery, codeZone, groupCards, nameLines, translateJapanese, zoneCodes, type Match, type ScannedCard } from "@/lib/scan";
import { useTheme, holoFill } from "@/theme";
import { usePageTitle } from "@/lib/page-title";
import { tr, trn } from "@/lib/i18n";
import { cardPath } from "@/lib/slug";

type Found = { key: number; thumb: string; read: string; candidates: ScanCandidate[]; pick: number; on: boolean; quantity: number; open: boolean; grade?: string };

/** Desempate visual: entre los candidatos con el mismo puntaje de texto, primero el que más se parece en color. */
async function reorderByLook(image: RGBAImage, card: ScannedCard): Promise<ScanCandidate[]> {
  const { catalogLook, looksInPhoto, lookSimilarity } = await import("@/lib/ocr/browser");
  const list = card.candidates as unknown as ScanCandidate[];
  const top = list[0]?.score ?? 0;
  const tied = list.filter((c) => c.score >= top - 0.02 && c.image_url).slice(0, 12);
  if (tied.length < 2) return list;
  const photo = looksInPhoto(image, card.box);
  const sims = new Map<number, number>();
  await Promise.all(tied.map(async (c) => {
    const ref = await catalogLook(proxiedImage(c.image_url!));
    if (ref) sims.set(c.id, lookSimilarity(photo, ref));
  }));
  const sortedTied = [...tied].sort((a, b) => (sims.get(b.id) ?? -1) - (sims.get(a.id) ?? -1));
  const rest = list.filter((c) => !tied.includes(c));
  return [...sortedTied, ...rest];
}

export default function ScanScreen() {
  usePageTitle(tr("Escanear cartas"));
  const t = useTheme();
  const money = useMoney();
  const router = useRouter();
  const { user } = useAuth();
  const { target, setView } = usePortfolios();
  const [image, setImage] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [found, setFound] = useState<Found[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const run = useRef(0);

  const box = { backgroundColor: t.card, borderColor: t.border, borderWidth: 1, borderRadius: 12, padding: 12, gap: 10 } as const;
  const primary = { ...holoFill(), borderRadius: 10, paddingHorizontal: 16, paddingVertical: 12, alignItems: "center" } as const;
  const secondary = { borderWidth: 1, borderColor: t.border, backgroundColor: t.card, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 11, alignItems: "center" } as const;
  const chosen = useMemo(() => (found ?? []).filter((f) => f.on && f.candidates[f.pick]), [found]);

  // En la web, un <input type=file> oculto abre la cámara del celular o el selector de archivos.
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.style.display = "none";
    input.onchange = () => {
      const file = input.files?.[0];
      input.value = "";
      if (file) void scan(file);
    };
    document.body.appendChild(input);
    inputRef.current = input;
    // Se empieza a bajar el lector desde que abres la pantalla, así la primera foto tarda menos.
    void import("@/lib/ocr/browser").then((m) => m.loadReader()).catch(() => {});
    return () => { input.remove(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (camera: boolean) => {
    const input = inputRef.current;
    if (!input) return;
    if (camera) input.setAttribute("capture", "environment");
    else input.removeAttribute("capture");
    input.click();
  };

  const scan = async (file: File) => {
    const me = ++run.current;
    setImage(URL.createObjectURL(file)); setError(null); setFound(null); setResults(null);
    try {
      const ocr = await import("@/lib/ocr/browser");
      setStatus(tr("Preparando el lector…"));
      await ocr.loadReader((p) => me === run.current && setStatus(tr("Descargando el lector (solo la primera vez)… {v}%", { v: Math.round(p * 100) })));
      const { image: img, canvas } = await ocr.decodePhoto(file);
      setStatus(tr("Buscando texto en la foto…"));
      const lines = translateJapanese(await ocr.readPhoto(img, (p) => me === run.current && setStatus(tr("Leyendo la foto… {v}%", { v: Math.round(p * 100) })), () => me === run.current && setStatus(tr("Leyendo el japonés (la primera vez baja otro lector)…"))));
      if (me !== run.current) return;
      setStatus(tr("Buscando las cartas…"));
      const names = nameLines(lines), codes = codeLines(lines);
      const q = codeQuery(codes);
      const r = await api.scanMatch(names.map((n) => n.text), q.codes, q.weak);
      const byLine = new Map<number, Match[]>();
      names.forEach((n, k) => byLine.set(n.i, (r.lines[k] ?? []) as unknown as Match[]));
      const cards = groupCards(lines, byLine, new Map(Object.entries(r.codes) as [string, Match[]][]));
      if (me !== run.current) return;
      setStatus(null);
      if (!cards.length) {
        setFound([]);
        setError(tr("No reconocimos ninguna carta. Toma la foto de frente, con luz pareja y sin reflejos sobre el nombre, o búscala abajo."));
        return;
      }
      setFound(cards.map((c, key) => ({
        key, thumb: ocr.cropDataUrl(canvas, c.box), read: c.title.text,
        candidates: c.candidates as unknown as ScanCandidate[], pick: 0, on: true, quantity: 1, open: false, grade: c.grade,
      })));
      // En segundo plano: leer de cerca el código de las cartas que salieron sin él (hasta 12) y luego
      // desempatar por imagen. Si algo falla, se queda lo que ya se ve.
      void (async () => {
        const missing = cards.map((c, key) => ({ c, key })).filter(({ c }) => !c.code).slice(0, 12);
        const zone = new Map<number, string[]>();
        // La foto a más resolución, solo si hace falta (los códigos miden pocos pixeles).
        const full = missing.length ? (await ocr.decodePhoto(file, 2600)).image : img;
        const scale = full.width / img.width;
        for (const { c, key } of missing) {
          if (me !== run.current) return;
          const codes = zoneCodes(await ocr.readZone(full, scale, codeZone(c)).catch(() => []));
          if (codes.length) zone.set(key, codes);
        }
        const all = [...new Set([...zone.values()].flat())];
        if (all.length && me === run.current) {
          const z = await api.scanMatch([], all.slice(0, 40)).catch(() => null);
          const zm = new Map(Object.entries(z?.codes ?? {}) as [string, Match[]][]);
          for (const [key, codes] of zone) {
            const c = cards[key];
            if (!attachZoneCode(c, codes, zm)) continue;
            setFound((fs) => fs?.map((f) => (f.key === key && f.pick === 0 ? { ...f, candidates: c.candidates as unknown as ScanCandidate[] } : f)) ?? fs);
          }
        }
        cards.forEach((c, key) => {
          void reorderByLook(img, c).then((list) => {
            if (me !== run.current) return;
            setFound((fs) => fs?.map((f) => (f.key === key && f.pick === 0 ? { ...f, candidates: list } : f)) ?? fs);
          }).catch(() => {});
        });
      })().catch(() => {});
    } catch (e) {
      if (me !== run.current) return;
      setStatus(null);
      setError((e as Error).message || tr("No se pudo leer la foto."));
    }
  };

  const update = (key: number, patch: Partial<Found>) => setFound((fs) => fs?.map((f) => (f.key === key ? { ...f, ...patch } : f)) ?? fs);

  const search = async (q: string) => {
    if (q.trim().length < 2) return;
    setResults(null);
    try { setResults(await api.search({ q: q.trim() })); } catch { setError(tr("No se pudo buscar. Intenta de nuevo.")); }
  };

  const addAll = async () => {
    if (!user) { router.push("/portafolio?modo=registro"); return; }
    setBusy(true); setError(null);
    try {
      const r = await api.addToPortfolio(chosen.map((f) => ({ product_id: f.candidates[f.pick].id, quantity: f.quantity, ...(f.grade ? { sub_type: f.grade } : {}) })), target?.id);
      setView(r.portfolio_id);
      refreshPortfolios();
      router.replace("/portafolio");
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  if (Platform.OS !== "web") {
    return (
      <View style={{ padding: 16 }}>
        <Stack.Screen options={{ title: tr("Escanear cartas") }} />
        <View style={box}>
          <Text style={{ color: t.text, fontWeight: "700" }}>{tr("Muy pronto en la app")}</Text>
          <Text style={{ color: t.muted }}>{tr("Por ahora el escaneo funciona en micolector.ogcmaster11.workers.dev/escanear, desde el navegador de tu celular.")}</Text>
        </View>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 12, maxWidth: 820, width: "100%", alignSelf: "center" }}>
      <Stack.Screen options={{ title: tr("Escanear cartas") }} />
      <Text style={{ color: t.text, fontFamily: t.display, fontSize: 24, fontWeight: "700" }}>{tr("Escanear cartas")}</Text>
      <Text style={{ color: t.muted, fontSize: 14 }}>
        {tr("Toma una foto de una carta o de varias a la vez (hasta unas 12, acomodadas en filas), de frente y con luz pareja. Leemos el nombre y el código en tu dispositivo; la foto no se sube a ningún lado.")}
      </Text>
      <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap" }}>
        <Pressable onPress={() => pick(true)} style={[primary, { flexGrow: 1 }]} accessibilityRole="button">
          <Text style={{ color: t.accentText, fontWeight: "700" }}>{image ? tr("Tomar otra foto") : tr("Tomar foto")}</Text>
        </Pressable>
        <Pressable onPress={() => pick(false)} style={[secondary, { flexGrow: 1 }]} accessibilityRole="button">
          <Text style={{ color: t.text, fontWeight: "600" }}>{tr("Elegir de la galería")}</Text>
        </Pressable>
      </View>

      {image && status && (
        <View style={[box, { flexDirection: "row", alignItems: "center" }]}>
          <Image source={{ uri: image }} style={{ width: 72, height: 96, borderRadius: 6, backgroundColor: t.bg }} resizeMode="cover" accessibilityLabel={tr("Tu foto")} />
          <ActivityIndicator color={t.accent} />
          <Text style={{ color: t.muted, flex: 1 }}>{status}</Text>
        </View>
      )}
      {error && <Text style={{ color: t.down }}>{error}</Text>}

      {found && found.length > 0 && (
        <Text style={{ color: t.text, fontWeight: "700", fontSize: 16 }}>
          {found.length === 1 ? tr("Encontramos 1 carta") : tr("Encontramos {length} cartas", { length: found.length })}
          <Text style={{ color: t.muted, fontWeight: "400", fontSize: 13 }}>{tr("  · revisa la versión de cada una")}</Text>
        </Text>
      )}

      {found?.map((f) => {
        const c = f.candidates[f.pick];
        return (
          <View key={f.key} style={[box, !f.on && { opacity: 0.55 }]}>
            <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
              <Pressable
                onPress={() => update(f.key, { on: !f.on })}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: f.on }}
                style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: f.on ? t.accent : t.border, backgroundColor: f.on ? t.accent : "transparent", alignItems: "center", justifyContent: "center" }}
              >
                {f.on && <Text style={{ color: t.accentText, fontSize: 13, fontWeight: "800" }}>✓</Text>}
              </Pressable>
              <Image source={{ uri: f.thumb }} style={{ width: 54, height: 76, borderRadius: 4, backgroundColor: t.bg }} resizeMode="cover" accessibilityLabel={tr("Carta en tu foto")} />
              {c ? (
                <Pressable onPress={() => router.push(cardPath(c))} style={{ flexDirection: "row", gap: 10, alignItems: "center", flex: 1 }}>
                  <CardImage url={c.image_url} style={{ width: 54, height: 76, borderRadius: 4 }} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={{ color: t.text, fontWeight: "700" }} numberOfLines={2}>{c.name}</Text>
                    <Text style={{ color: t.muted, fontSize: 12 }} numberOfLines={1}>{c.set_name}{c.number ? ` · ${c.number}` : ""}</Text>
                    {f.grade && (
                      <Text style={{ alignSelf: "flex-start", color: t.accent, borderColor: t.accent, borderWidth: 1, borderRadius: 6, paddingHorizontal: 6, fontSize: 11, fontWeight: "700" }} accessibilityLabel={tr("Gradeada {v}", { v: f.grade })}>
                        {f.grade}
                      </Text>
                    )}
                    <Text style={{ color: t.text, fontWeight: "600", fontSize: 13 }}>{c.market == null ? tr("Sin precio") : `${c.listed ? "⚠ " : ""}${money(c.market)}`}</Text>
                  </View>
                </Pressable>
              ) : (
                <Text style={{ color: t.muted, flex: 1 }}>{tr("Leímos “{read}”, pero no encontramos la carta.", { read: f.read })}</Text>
              )}
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              {f.candidates.length > 1 && (
                <Pressable onPress={() => update(f.key, { open: !f.open })} style={{ paddingVertical: 4, paddingRight: 8 }}>
                  <Text style={{ color: t.accent, fontWeight: "600" }}>{f.open ? tr("Ocultar versiones") : tr("¿No es esta? Ver {v} más", { v: Math.min(f.candidates.length, 12) - 1 })}</Text>
                </Pressable>
              )}
              <View style={{ flex: 1 }} />
              <Pressable onPress={() => update(f.key, { quantity: Math.max(1, f.quantity - 1) })} style={{ paddingHorizontal: 8 }} accessibilityLabel={tr("Menos")}>
                <Text style={{ color: t.text, fontSize: 18 }}>−</Text>
              </Pressable>
              <Text style={{ color: t.text, fontWeight: "700", minWidth: 22, textAlign: "center" }}>{f.quantity}</Text>
              <Pressable onPress={() => update(f.key, { quantity: Math.min(999, f.quantity + 1) })} style={{ paddingHorizontal: 8 }} accessibilityLabel={tr("Más")}>
                <Text style={{ color: t.text, fontSize: 18 }}>+</Text>
              </Pressable>
            </View>
            {f.open && (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {f.candidates.slice(0, 12).map((o, j) => (
                  <Pressable
                    key={o.id}
                    onPress={() => update(f.key, { pick: j, on: true, open: false })}
                    style={{ width: 112, padding: 6, gap: 4, borderRadius: 8, borderWidth: 1, borderColor: f.pick === j ? t.accent : t.border, backgroundColor: f.pick === j ? t.accentSoft : "transparent" }}
                    accessibilityLabel={tr("Elegir {name}", { name: o.name })}
                  >
                    <CardImage url={o.image_url} style={{ width: 100, height: 140, borderRadius: 4 }} />
                    <Text style={{ color: t.text, fontSize: 11 }} numberOfLines={2}>{o.name}</Text>
                    <Text style={{ color: t.muted, fontSize: 10 }} numberOfLines={1}>{o.set_name}</Text>
                    <Text style={{ color: t.text, fontSize: 11, fontWeight: "600" }}>{o.market == null ? tr("Sin precio") : `${o.listed ? "⚠ " : ""}${money(o.market)}`}</Text>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        );
      })}

      {found && found.length > 0 && (
        <>
          {user && <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}><TargetButton t={t} /></View>}
          <Pressable onPress={addAll} disabled={busy || !chosen.length} style={[primary, (busy || !chosen.length) && { opacity: 0.6 }]}>
            <Text style={{ color: t.accentText, fontWeight: "700" }}>
              {!user ? tr("Crea tu cuenta para guardarlas") : busy ? tr("Agregando…") : trn(chosen.length, "Agregar {n} carta al portafolio", "Agregar {n} cartas al portafolio")}
            </Text>
          </Pressable>
        </>
      )}

      {(image || found) && !status && (
        <View style={{ gap: 8, marginTop: 4 }}>
          <Text style={{ color: t.muted, fontSize: 13 }}>{tr("¿Faltó alguna? Búscala por nombre y número:")}</Text>
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => search(query)}
            returnKeyType="search"
            placeholder={tr("Ej. Son Goku FB03-036")}
            placeholderTextColor={t.muted}
            style={{ color: t.text, backgroundColor: t.card, borderWidth: 1, borderColor: t.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 }}
            accessibilityLabel={tr("Buscar una carta")}
          />
        </View>
      )}
      {results && (results.length === 0 ? (
        <Text style={{ color: t.muted }}>{tr("Sin resultados. Ajusta el nombre o el número y presiona Enter.")}</Text>
      ) : (
        results.slice(0, 10).map((r) => (
          <ProductRow
            key={r.id}
            t={t}
            href={cardPath(r)}
            image={r.image_url}
            title={r.name}
            line1={`${r.set_name}${r.number ? ` · ${r.number}` : ""}`}
            line2={r.game_name}
            price={r.market == null ? tr("Sin precio") : `${r.listed ? "⚠ " : ""}${money(r.market)}`}
            change={r.change_pct}
          />
        ))
      ))}
      {!image && (
        <Pressable onPress={() => router.push("/lote")}>
          <Text style={{ color: t.accent, textAlign: "center" }}>{tr("¿Tienes una lista escrita? Pégala y agrégalas en lote")}</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}
