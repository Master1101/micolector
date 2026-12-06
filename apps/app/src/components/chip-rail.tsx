// Fila horizontal de chips que siempre se puede recorrer: con el dedo, con la rueda del mouse,
// arrastrando con el mouse o con las flechas ‹ › que aparecen cuando hay más chips fuera de la vista.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from "react-native";
import type { Theme } from "@/theme";
import { tr } from "@/lib/i18n";
import { toLocalDelta } from "@/lib/web-zoom";

type DomNode = HTMLElement & { scrollLeft: number };

export function ChipRail({ t, children, label }: { t: Theme; children: ReactNode; label?: string }) {
  const ref = useRef<ScrollViewInstance>(null);
  const [x, setX] = useState(0);
  const [viewW, setViewW] = useState(0);
  const [contentW, setContentW] = useState(0);
  const canLeft = x > 4;
  const canRight = x + viewW < contentW - 4;

  // En web: la rueda vertical mueve la fila de lado y se puede arrastrar con el mouse.
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const node = (ref.current as unknown as { getScrollableNode?: () => DomNode })?.getScrollableNode?.();
    if (!node) return;
    const onWheel = (e: WheelEvent) => {
      if (node.scrollWidth <= node.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const before = node.scrollLeft;
      node.scrollLeft += e.deltaY;
      // Solo se "come" la rueda si la fila se movió; en los extremos la página sigue bajando.
      if (node.scrollLeft !== before) e.preventDefault();
    };
    let startX = 0, startLeft = 0, down = false, dragged = false;
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      down = true; dragged = false; startX = e.clientX; startLeft = node.scrollLeft;
    };
    const onMove = (e: PointerEvent) => {
      if (!down) return;
      const dx = e.clientX - startX;
      if (!dragged && Math.abs(dx) < 5) return;
      dragged = true;
      node.scrollLeft = startLeft - toLocalDelta(node, dx);
      node.style.cursor = "grabbing";
    };
    const onUp = () => { down = false; node.style.cursor = ""; };
    // Si se arrastró, el clic al soltar no debe elegir el chip.
    const onClick = (e: MouseEvent) => { if (dragged) { e.stopPropagation(); e.preventDefault(); dragged = false; } };
    node.addEventListener("wheel", onWheel, { passive: false });
    node.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    node.addEventListener("click", onClick, true);
    return () => {
      node.removeEventListener("wheel", onWheel);
      node.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      node.removeEventListener("click", onClick, true);
    };
  }, []);

  const page = (dir: 1 | -1) => {
    const step = Math.max(160, viewW * 0.7);
    ref.current?.scrollTo({ x: Math.max(0, Math.min(contentW - viewW, x + dir * step)), animated: true });
  };
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => setX(e.nativeEvent.contentOffset.x);

  const arrow = (dir: 1 | -1) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={dir === 1 ? tr("Ver más a la derecha") : tr("Ver más a la izquierda")}
      onPress={() => page(dir)}
      style={[s.arrow, dir === 1 ? { right: 0 } : { left: 0 }, { backgroundColor: t.bg, borderColor: t.border }]}
    >
      <Text style={{ color: t.text, fontSize: 18, lineHeight: 20, fontWeight: "700" }}>{dir === 1 ? "›" : "‹"}</Text>
    </Pressable>
  );

  return (
    <View style={s.wrap}>
      {label ? <Text style={{ color: t.muted, fontSize: 13 }}>{label}</Text> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <ScrollView
          ref={ref}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[s.chips, { paddingHorizontal: canLeft || canRight ? 2 : 0 }]}
          onScroll={onScroll}
          scrollEventThrottle={32}
          onLayout={(e) => setViewW(e.nativeEvent.layout.width)}
          onContentSizeChange={(w) => setContentW(w)}
        >
          {children}
        </ScrollView>
        {canLeft && arrow(-1)}
        {canRight && arrow(1)}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flexDirection: "row", alignItems: "center", gap: 8 },
  chips: { gap: 8, alignItems: "center" },
  arrow: {
    position: "absolute", top: "50%", marginTop: -15, width: 30, height: 30, borderRadius: 15, borderWidth: 1,
    alignItems: "center", justifyContent: "center",
    shadowColor: "#000", shadowOpacity: 0.18, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 3,
  },
});
