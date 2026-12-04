// Diseño de pantallas anchas para Buscar, página de set y Portafolio:
// la cabecera ocupa todo el ancho y, debajo, las cartas a la izquierda y los filtros a la derecha,
// que se quedan fijos al bajar. En celular estas pantallas siguen usando su lista normal.
import type { ReactNode } from "react";
import { Platform, ScrollView, StyleSheet, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent, type ViewStyle } from "react-native";
import { useContentWidth } from "@/lib/layout";
import { PAGE_MAX, type Theme } from "@/theme";

/** Ancho de la barra de filtros a la derecha. */
export const SIDEBAR = 290;
/** Desde este ancho los filtros pasan a la barra lateral. */
export const WIDE = 1024;
const GAP = 16;
const NAV = 60;

/** Columnas y ancho de tarjeta para el área de cartas junto a la barra de filtros. */
export function useWideGrid() {
  const width = useContentWidth();
  const area = Math.min(width, PAGE_MAX) - 32 - SIDEBAR - GAP;
  const cols = Math.max(2, Math.min(8, Math.floor((area + 8) / 173)));
  return { cols, tileWidth: Math.floor((area - 8 * (cols - 1)) / cols) };
}

export function WidePage({
  t, header, sidebar, children, footer, onEndReached,
}: {
  t: Theme;
  header: ReactNode;
  /** Sin barra, las cartas usan todo el ancho (p. ej. al ver juegos y sets). */
  sidebar?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  onEndReached?: () => void;
}) {
  const { height } = useWindowDimensions();
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
    if (contentOffset.y + layoutMeasurement.height > contentSize.height - 800) onEndReached?.();
  };
  // En web la barra se queda pegada arriba al bajar; si es más alta que la pantalla, se recorre sola.
  const sticky = (Platform.OS === "web" ? { position: "sticky", top: GAP } : {}) as unknown as ViewStyle;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.screen }} onScroll={onScroll} scrollEventThrottle={100}>
      <View style={s.page}>
        {header}
        <View style={s.row}>
          <View style={{ flex: 1, minWidth: 0 }}>
            {children}
            {footer}
          </View>
          {sidebar ? (
            <View style={[s.side, sticky]}>
              <ScrollView style={{ maxHeight: height - NAV - GAP * 2 }} contentContainerStyle={[s.sideInner, { backgroundColor: t.card, borderColor: t.border }]}>
                {sidebar}
              </ScrollView>
            </View>
          ) : null}
        </View>
      </View>
    </ScrollView>
  );
}

/** Cartas en cuadrícula o lista dentro de WidePage. */
export function WideItems<T>({ items, grid, render, empty }: { items: T[]; grid: boolean; render: (item: T) => ReactNode; empty?: ReactNode }) {
  if (!items.length) return <>{empty}</>;
  return <View style={grid ? s.grid : s.list}>{items.map(render)}</View>;
}

const s = StyleSheet.create({
  page: { paddingHorizontal: 16, paddingBottom: 40, maxWidth: PAGE_MAX, width: "100%", alignSelf: "center" },
  row: { flexDirection: "row", gap: GAP, alignItems: "flex-start" },
  side: { width: SIDEBAR, flexShrink: 0 },
  sideInner: { padding: 14, gap: 8, borderWidth: 1, borderRadius: 12 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  list: { gap: 8 },
});
