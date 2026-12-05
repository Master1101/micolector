// Barra de abajo en celular y pantallas angostas. Vive fuera de las pantallas (en _layout.tsx), así que
// siempre se ve: también en la ficha de una carta, un set, Mi cuenta o Ayuda. Respeta el área segura del
// teléfono (la rayita de inicio del iPhone) y en medio lleva el botón de escanear con brillo foil.
import { Platform, Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { usePathname, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CameraIcon, ExploreIcon, HomeIcon, PortfolioIcon, SearchIcon } from "@/components/icons";
import { useTheme, holoFill } from "@/theme";
import { tr } from "@/lib/i18n";

type Item = { href: string; label: string; icon: typeof HomeIcon; match: (p: string) => boolean };

export const NAV_ITEMS: Item[] = [
  { href: "/", label: tr("Inicio"), icon: HomeIcon, match: (p) => p === "/" },
  { href: "/explorar", label: tr("Explorar"), icon: ExploreIcon, match: (p) => p.startsWith("/explorar") },
  { href: "/escanear", label: tr("Escanear"), icon: CameraIcon, match: (p) => p.startsWith("/escanear") },
  { href: "/buscar", label: tr("Buscar"), icon: SearchIcon, match: (p) => p.startsWith("/buscar") || p.startsWith("/set") || p.startsWith("/card") },
  { href: "/portafolio", label: tr("Portafolio"), icon: PortfolioIcon, match: (p) => p.startsWith("/portafolio") || p.startsWith("/lote") },
];

/** Alto de la barra sin el área segura. */
export const BOTTOM_NAV = 58;

export function BottomNav() {
  const t = useTheme();
  const router = useRouter();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  // En la web del iPhone el área segura sale de CSS (env); en la app, de react-native-safe-area-context.
  const safe = (Platform.OS === "web"
    ? { paddingBottom: "max(6px, env(safe-area-inset-bottom))" }
    : { paddingBottom: Math.max(6, insets.bottom) }) as unknown as ViewStyle;
  return (
    <View
      accessibilityRole="tablist"
      style={[s.bar, { backgroundColor: t.navSolid, borderTopColor: t.border }, safe, glass]}
    >
      {NAV_ITEMS.map((it) => {
        const active = it.match(path);
        const Icon = it.icon;
        const scan = it.href === "/escanear";
        // Escanear se abre encima (para regresar a donde estabas); las secciones se cambian sin apilar.
        const go = () => (scan ? router.push("/escanear") : router.navigate(it.href as "/"));
        return (
          <Pressable
            key={it.href}
            onPress={go}
            accessibilityRole="tab"
            aria-selected={active}
            accessibilityLabel={it.label}
            style={s.item}
          >
            {scan ? (
              <View style={[s.scan, holoFill(), { shadowColor: t.accent }]}>
                <CameraIcon color={t.accentText} size={22} />
              </View>
            ) : (
              <View style={[s.pill, active && { backgroundColor: t.accentSoft }]}>
                <Icon color={active ? t.accent : t.muted} size={22} />
              </View>
            )}
            <Text style={[s.label, { color: active ? t.text : t.muted, fontWeight: active ? "700" : "500" }]} numberOfLines={1}>
              {it.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const glass = (Platform.OS === "web" ? { backdropFilter: "blur(24px) saturate(180%)" } : {}) as object;

const s = StyleSheet.create({
  bar: {
    flexDirection: "row", alignItems: "flex-end", justifyContent: "space-around",
    borderTopWidth: 1, paddingTop: 6, minHeight: BOTTOM_NAV, zIndex: 30,
  },
  item: { flex: 1, alignItems: "center", justifyContent: "flex-end", gap: 2, minWidth: 0, paddingBottom: 2 },
  pill: { width: 52, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  label: { fontSize: 11 },
  scan: {
    width: 50, height: 50, borderRadius: 25, alignItems: "center", justifyContent: "center", marginTop: -18,
    shadowOpacity: 0.45, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 8,
  },
});
