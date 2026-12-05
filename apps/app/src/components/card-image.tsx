import { useState } from "react";
import { Image, type ImageStyle } from "expo-image";
import type { StyleProp } from "react-native";
import { imageSrc } from "@/lib/api";

/**
 * Imagen de carta. La BD guarda la miniatura de 200px de TCGplayer; para la ficha pedimos la de 400px
 * con el mismo patrón y, si no existe, regresamos a la original.
 */
export function CardImage({ url, style, large = false, alt = "" }: { url: string | null; style: StyleProp<ImageStyle>; large?: boolean; alt?: string }) {
  const big = large && url ? url.replace(/_200w\.jpg$/, "_400w.jpg") : url;
  const [failed, setFailed] = useState(false);
  return (
    <Image
      source={imageSrc(failed ? url : big)}
      style={style}
      contentFit="contain"
      alt={alt}
      transition={150}
      // La foto grande de la ficha es lo principal de la página: se pide antes que todo lo demás.
      priority={large ? "high" : "normal"}
      onError={() => !failed && big !== url && setFailed(true)}
    />
  );
}
