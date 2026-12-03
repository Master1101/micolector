// Escanear una carta: tomas o eliges una foto, el texto se lee en tu propio dispositivo (Tesseract, gratis)
// y buscamos la carta por nombre y número. Por ahora funciona en la web, también desde el navegador del celular.
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { Stack, useRouter } from "expo-router";
import { Chip } from "@/components/chip";
import { ProductRow } from "@/components/product-views";
import { api, type SearchResult } from "@/lib/api";
import { useMoney } from "@/lib/currency";
import { suggestQuery } from "@/lib/scan";
import { useTheme, holoFill } from "@/theme";
import { usePageTitle } from "@/lib/page-title";

const TESSERACT_URL = "https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js";

type TesseractLike = { recognize: (img: string, lang: string, opts?: { logger?: (m: { status: string; progress: number }) => void }) => Promise<{ data: { text: string } }> };

/** Carga Tesseract una sola vez desde el CDN (no pesa en la app hasta que alguien escanea). */
let loading: Promise<TesseractLike> | null = null;
function loadTesseract(): Promise<TesseractLike> {
  const w = globalThis as unknown as { Tesseract?: TesseractLike; document?: Document };
  if (w.Tesseract) return Promise.resolve(w.Tesseract);
  loading ??= new Promise((resolve, reject) => {
    const s = w.document!.createElement("script");
    s.src = TESSERACT_URL;
    s.async = true;
    s.onload = () => (w.Tesseract ? resolve(w.Tesseract) : reject(new Error("No se pudo cargar el lector")));
    s.onerror = () => { loading = null; reject(new Error("No se pudo cargar el lector de texto. Revisa tu conexión.")); };
    w.document!.head.appendChild(s);
  });
  return loading;
}

export default function ScanScreen() {
  usePageTitle("Escanear carta");
  const t = useTheme();
  const money = useMoney();
  const router = useRouter();
  const [image, setImage] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [names, setNames] = useState<string[]>([]);
  const [number, setNumber] = useState<string | null>(null);
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const box = { backgroundColor: t.card, borderColor: t.border, borderWidth: 1, borderRadius: 12, padding: 14, gap: 10 } as const;
  const primary = { ...holoFill(), borderRadius: 10, paddingHorizontal: 16, paddingVertical: 12, alignItems: "center" } as const;
  const secondary = { borderWidth: 1, borderColor: t.border, backgroundColor: t.card, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 11, alignItems: "center" } as const;

  // En la web, un <input type=file> oculto abre la cámara del celular o el selector de archivos.
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.style.display = "none";
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => { void read(String(reader.result)); };
      reader.readAsDataURL(file);
      input.value = "";
    };
    document.body.appendChild(input);
    inputRef.current = input;
    return () => { input.remove(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // "Tomar foto" abre directo la cámara trasera del celular; "Elegir de la galería" abre tus fotos o archivos.
  const pick = (camera: boolean) => {
    const input = inputRef.current;
    if (!input) return;
    if (camera) input.setAttribute("capture", "environment");
    else input.removeAttribute("capture");
    input.click();
  };

  const search = async (q: string) => {
    if (q.trim().length < 2) return;
    setResults(null);
    try {
      setResults(await api.search({ q: q.trim() }));
    } catch {
      setError("No se pudo buscar. Intenta de nuevo.");
    }
  };

  const read = async (dataUrl: string) => {
    setImage(dataUrl); setError(null); setResults(null); setQuery(""); setNames([]); setNumber(null);
    try {
      setStatus("Preparando el lector…");
      const T = await loadTesseract();
      const { data } = await T.recognize(dataUrl, "eng", {
        logger: (m) => { if (m.status === "recognizing text") setStatus(`Leyendo la carta… ${Math.round(m.progress * 100)}%`); },
      });
      const s = suggestQuery(data.text);
      setNames(s.names); setNumber(s.number); setQuery(s.query); setStatus(null);
      if (s.query) await search(s.query);
      else setError("No pudimos leer el nombre. Escríbelo abajo o toma otra foto con más luz.");
    } catch (e) {
      setStatus(null);
      setError((e as Error).message || "No se pudo leer la foto.");
    }
  };

  if (Platform.OS !== "web") {
    return (
      <View style={{ padding: 16 }}>
        <Stack.Screen options={{ title: "Escanear carta" }} />
        <View style={box}>
          <Text style={{ color: t.text, fontWeight: "700" }}>Muy pronto en la app</Text>
          <Text style={{ color: t.muted }}>Por ahora el escaneo funciona en micolector.vercel.app/escanear, desde el navegador de tu celular.</Text>
        </View>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 12, maxWidth: 760, width: "100%", alignSelf: "center" }}>
      <Stack.Screen options={{ title: "Escanear carta" }} />
      <Text style={{ color: t.text, fontFamily: t.display, fontSize: 24, fontWeight: "700" }}>Escanear carta</Text>
      <Text style={{ color: t.muted, fontSize: 14 }}>
        Toma una foto de frente, con buena luz, donde se lean el nombre y el número. La foto se lee en tu dispositivo y no se sube a ningún lado.
      </Text>
      <Pressable onPress={() => pick(true)} style={primary} accessibilityRole="button">
        <Text style={{ color: t.accentText, fontWeight: "700" }}>{image ? "Tomar otra foto" : "Tomar foto"}</Text>
      </Pressable>
      <Pressable onPress={() => pick(false)} style={secondary} accessibilityRole="button">
        <Text style={{ color: t.text, fontWeight: "600" }}>Elegir de la galería</Text>
      </Pressable>

      {image && (
        <View style={[box, { flexDirection: "row", alignItems: "flex-start" }]}>
          <Image source={{ uri: image }} style={{ width: 96, height: 134, borderRadius: 6, backgroundColor: t.bg }} resizeMode="cover" accessibilityLabel="Foto de la carta" />
          <View style={{ flex: 1, gap: 8 }}>
            {status ? (
              <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                <ActivityIndicator color={t.accent} />
                <Text style={{ color: t.muted }}>{status}</Text>
              </View>
            ) : (
              <>
                <Text style={{ color: t.muted, fontSize: 13 }}>
                  {number ? `Número encontrado: ${number}` : "No encontramos el número; puedes escribirlo."}
                </Text>
                {names.length > 1 && (
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    {names.map((n) => {
                      const q = [n, number].filter(Boolean).join(" ");
                      return <Chip key={n} t={t} label={n} active={query === q} onPress={() => { setQuery(q); void search(q); }} />;
                    })}
                  </View>
                )}
              </>
            )}
          </View>
        </View>
      )}

      {(image || query) && !status && (
        <TextInput
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={() => search(query)}
          returnKeyType="search"
          placeholder="Nombre y número de la carta"
          placeholderTextColor={t.muted}
          style={{ color: t.text, backgroundColor: t.card, borderWidth: 1, borderColor: t.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 }}
          accessibilityLabel="Búsqueda de la carta escaneada"
        />
      )}
      {error && <Text style={{ color: t.down }}>{error}</Text>}

      {results && (results.length === 0 ? (
        <Text style={{ color: t.muted }}>Sin resultados. Ajusta el nombre o el número y presiona Enter.</Text>
      ) : (
        results.slice(0, 10).map((r) => (
          <ProductRow
            key={r.id}
            t={t}
            href={`/card/${r.id}`}
            image={r.image_url}
            title={r.name}
            line1={`${r.set_name}${r.number ? ` · ${r.number}` : ""}`}
            line2={r.game_name}
            price={r.market == null ? "Sin precio" : money(r.market)}
            change={r.change_pct}
          />
        ))
      ))}
      {results && results.length > 0 && (
        <Text style={{ color: t.muted, fontSize: 12 }}>Toca la carta correcta para ver su precio y agregarla a tu portafolio.</Text>
      )}
      {!image && (
        <Pressable onPress={() => router.push("/lote")}>
          <Text style={{ color: t.accent, textAlign: "center" }}>¿Tienes muchas? Pega tu lista y agrégalas en lote</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}
