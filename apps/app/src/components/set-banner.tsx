// Imagen de un set: la portada de TCGplayer (banner_url) a lo ancho; si no existe o no carga,
// la imagen de siempre (caja, sobre o carta) completa; si tampoco hay, el código del set.
import { useState } from "react";
import { Text, type StyleProp, type ViewStyle, View } from "react-native";
import { Image } from "expo-image";
import { type Theme } from "@/theme";
import { imageSrc } from "@/lib/api";

// Si una portada falló una vez, no se vuelve a pedir mientras la app esté abierta.
const failed = new Set<string>();

export function SetBanner({ t, banner, fallback, code, codeSize = 18, style }: {
  t: Theme; banner?: string | null; fallback?: string | null; code?: string; codeSize?: number; style?: StyleProp<ViewStyle>;
}) {
  const [bad, setBad] = useState(() => !!banner && failed.has(banner));
  const useBanner = !!banner && !bad;
  const src = useBanner ? banner : imageSrc(fallback ?? null);
  return (
    <View style={[{ backgroundColor: t.raised, alignItems: "center", justifyContent: "center", overflow: "hidden" }, style]}>
      {src ? (
        <Image
          key={src}
          source={src}
          style={{ width: "100%", height: "100%" }}
          contentFit={useBanner ? "cover" : "contain"}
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
