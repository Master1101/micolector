// Imagen de un set:
// - Portada de TCGplayer (banner_url) a lo ancho.
// - Sets japoneses: la foto del producto en su sitio oficial (banner_url, otro host), completa sobre el fondo.
// - Sin portada o si no carga: el abanico de 3 cartas del set (fan), como los juegos en Buscar; si no hay,
//   la imagen de siempre (caja, sobre o carta) completa; si tampoco hay, el código del set.
import { useState } from "react";
import { type LayoutChangeEvent, Text, type StyleProp, type ViewStyle, View } from "react-native";
import { Image } from "expo-image";
import { type Theme } from "@/theme";
import { imageSrc } from "@/lib/api";

// Si una portada falló una vez, no se vuelve a pedir mientras la app esté abierta.
const failed = new Set<string>();
const isTcgplayer = (url: string) => url.includes("tcgplayer-cdn.tcgplayer.com/set_icon/");

export function SetBanner({ t, banner, fan, fallback, code, codeSize = 18, style }: {
  t: Theme; banner?: string | null; fan?: string[] | null; fallback?: string | null; code?: string; codeSize?: number; style?: StyleProp<ViewStyle>;
}) {
  const [bad, setBad] = useState(() => !!banner && failed.has(banner));
  const useBanner = !!banner && !bad;
  const showFan = !useBanner && !!fan?.length;
  const src = useBanner ? imageSrc(banner) : imageSrc(fallback ?? null);
  const product = useBanner && !isTcgplayer(banner!);
  return (
    <View style={[{ backgroundColor: t.raised, alignItems: "center", justifyContent: "center", overflow: "hidden" }, style]}>
      {showFan ? (
        <CardFan urls={fan!} />
      ) : src ? (
        <Image
          key={src}
          source={src}
          // La foto del producto japonés no se recorta (sobre o caja con su nombre): va completa con un respiro.
          style={product ? { width: "88%", height: "88%" } : { width: "100%", height: "100%" }}
          contentFit={useBanner && !product ? "cover" : "contain"}
          transition={150}
          onError={() => { if (useBanner && banner) { failed.add(banner); setBad(true); } }}
          accessibilityIgnoresInvertColors
        />
      ) : code ? (
        <Text style={{ color: t.muted, fontWeight: "700", fontSize: codeSize }} numberOfLines={1}>{code}</Text>
      ) : null}
    </View>
  );
}

/**
 * Abanico de 3 cartas que llena el alto de la caja donde va. Si una foto no carga o sale cuadrada (sellado),
 * se cambia por la siguiente de la lista.
 */
export function CardFan({ urls }: { urls: string[] }) {
  const [h, setH] = useState(0);
  const [bad, setBad] = useState<Set<string>>(() => new Set());
  const drop = (url: string) => setBad((b) => (b.has(url) ? b : new Set(b).add(url)));
  const shown = urls.filter((u) => !bad.has(u)).slice(0, 3);
  const mid = (shown.length - 1) / 2;
  const cardH = Math.round(h * 0.8);
  const cardW = Math.round(cardH * 0.716);
  return (
    <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" }}
      onLayout={(e: LayoutChangeEvent) => setH(e.nativeEvent.layout.height)}>
      {h > 0 && shown.map((url, i) => (
        <Image
          key={url}
          source={imageSrc(url)}
          contentFit="cover"
          onError={() => drop(url)}
          onLoad={(e) => { const { width, height } = e.source; if (width && height && width / height > 0.85) drop(url); }}
          style={{
            position: "absolute", width: cardW, height: cardH, borderRadius: Math.max(3, cardW * 0.05),
            zIndex: i === Math.round(mid) ? 3 : 1,
            transform: [{ translateX: (i - mid) * cardW * 0.46 }, { rotate: `${(i - mid) * 9}deg` }],
          }}
          accessibilityIgnoresInvertColors
        />
      ))}
    </View>
  );
}
