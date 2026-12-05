// Esqueletos de carga: bloques que laten suave con la forma de lo que viene, en vez de un circulito girando.
// Así la página no "brinca" cuando llegan los datos y se siente más rápida.
import { useEffect, useRef } from "react";
import { AccessibilityInfo, Animated, View, type DimensionValue, type ViewStyle } from "react-native";
import type { Theme } from "@/theme";
import { tr } from "@/lib/i18n";

export function Bone({ t, w = "100%", h = 14, r = 8, style }: { t: Theme; w?: DimensionValue; h?: DimensionValue; r?: number; style?: ViewStyle }) {
  const pulse = useRef(new Animated.Value(0.55)).current;
  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (reduce) return;
      loop = Animated.loop(Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: false }),
        Animated.timing(pulse, { toValue: 0.55, duration: 700, useNativeDriver: false }),
      ]));
      loop.start();
    }).catch(() => {});
    return () => loop?.stop();
  }, [pulse]);
  return <Animated.View style={[{ width: w, height: h, borderRadius: r, backgroundColor: t.raised, opacity: pulse }, style]} />;
}

/** Contenedor que avisa a lectores de pantalla que se está cargando. */
export function Loading({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return (
    <View accessibilityLabel={tr("Cargando")} aria-busy style={style}>
      {children}
    </View>
  );
}

function Panel({ t, children, style }: { t: Theme; children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[{ backgroundColor: t.card, borderColor: t.border, borderWidth: 1, borderRadius: 16, padding: 16, gap: 10 }, style]}>{children}</View>;
}

/** Ficha de carta: foto, título y cuadro de precio. */
export function CardSkeleton({ t }: { t: Theme }) {
  return (
    <Loading style={{ padding: 16, gap: 16, maxWidth: 900, width: "100%", alignSelf: "center" }}>
      <Bone t={t} w={180} h={14} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 20 }}>
        <Bone t={t} w={260} h={362} r={12} style={{ maxWidth: "100%", marginHorizontal: "auto" }} />
        <View style={{ flex: 1, minWidth: 260, gap: 10 }}>
          <Bone t={t} w="70%" h={26} />
          <Bone t={t} w="40%" />
          <Bone t={t} w="55%" />
          <Panel t={t}><Bone t={t} w={120} h={12} /><Bone t={t} w="60%" h={32} /><Bone t={t} w={160} h={12} /></Panel>
          <Panel t={t}><Bone t={t} w={140} h={12} /><Bone t={t} w="90%" h={12} /></Panel>
        </View>
      </View>
    </Loading>
  );
}

/** Página de set: título, tres cuadros de datos y lista. */
export function SetSkeleton({ t }: { t: Theme }) {
  return (
    <Loading style={{ padding: 16, gap: 12 }}>
      <Bone t={t} w={200} h={14} />
      <Bone t={t} w="50%" h={26} />
      <Bone t={t} w="30%" />
      <View style={{ flexDirection: "row", gap: 8 }}>
        {[0, 1, 2].map((i) => <Bone key={i} t={t} h={58} r={12} style={{ flex: 1 }} />)}
      </View>
      <Bone t={t} h={46} r={12} />
      <ListSkeleton t={t} rows={6} />
    </Loading>
  );
}

/** Filas tipo lista (foto chica, dos renglones y precio). */
export function ListSkeleton({ t, rows = 5 }: { t: Theme; rows?: number }) {
  return (
    <View style={{ gap: 8 }}>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: t.border, backgroundColor: t.card }}>
          <Bone t={t} w={44} h={62} r={6} />
          <View style={{ flex: 1, gap: 8 }}><Bone t={t} w="65%" /><Bone t={t} w="40%" h={11} /></View>
          <Bone t={t} w={80} h={16} />
        </View>
      ))}
    </View>
  );
}

/** Explorar: cuadro del índice y dos listas. */
export function ExploreSkeleton({ t }: { t: Theme }) {
  return (
    <Loading style={{ gap: 16 }}>
      <Panel t={t}>
        <Bone t={t} w={200} h={12} />
        <Bone t={t} w={260} h={30} r={999} />
        <Bone t={t} w={140} h={40} />
        <Bone t={t} h={180} r={12} />
      </Panel>
      <ListSkeleton t={t} rows={5} />
    </Loading>
  );
}
