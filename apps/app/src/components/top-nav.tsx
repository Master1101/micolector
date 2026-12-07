// Menú superior para la web en pantallas anchas: logo, secciones, búsqueda rápida, moneda y cuenta.
// En celular y pantallas angostas se usa la barra de pestañas de abajo.
import { useState } from "react";
import { Platform, Pressable, Text, TextInput, useWindowDimensions, View } from "react-native";
import { usePathname, useRouter } from "expo-router";
import { AlertsBell } from "@/components/alerts-bell";
import { CurrencyToggle } from "@/components/currency-toggle";
import { ThemePicker } from "@/components/theme-picker";
import { CameraIcon, ExploreIcon, HomeIcon, PortfolioIcon, SearchIcon } from "@/components/icons";
import { useAuth } from "@/lib/auth";
import { NAV_WIDE } from "@/lib/layout";
import { PAGE_MAX, useTheme, type Theme, holoFill, holoText, sheetStyle } from "@/theme";
import { BRAND } from "@/lib/brand";
import { tr } from "@/lib/i18n";

// react-native-web agrega "hovered" al estado de Pressable (no viene en los tipos de React Native).
const isHovered = (state: object) => !!(state as { hovered?: boolean }).hovered;

/** Web en pantalla ancha: menú arriba en lugar de pestañas abajo. */
export function useIsWide() {
  const { width } = useWindowDimensions();
  return Platform.OS === "web" && width >= NAV_WIDE;
}

const LINKS = [
  { href: "/", label: tr("Inicio"), icon: HomeIcon, match: (p: string) => p === "/" },
  { href: "/explorar", label: tr("Explorar"), icon: ExploreIcon, match: (p: string) => p.startsWith("/explorar") },
  { href: "/buscar", label: tr("Buscar"), icon: SearchIcon, match: (p: string) => p.startsWith("/buscar") || p.startsWith("/set") || p.startsWith("/card") },
  { href: "/escanear", label: tr("Escanear"), icon: CameraIcon, match: (p: string) => p.startsWith("/escanear") },
  { href: "/portafolio", label: tr("Portafolio"), icon: PortfolioIcon, match: (p: string) => p.startsWith("/portafolio") },
] as const;

export function TopNav() {
  const t = useTheme();
  const router = useRouter();
  const path = usePathname();
  const [q, setQ] = useState("");
  const { width } = useWindowDimensions();
  // La búsqueda rápida solo aparece cuando cabe bien y la página no trae ya su propia barra de búsqueda.
  // Pantallas medianas (laptop chica, media ventana): menú más compacto para que todo quepa.
  const tight = width < 1000;
  const showSearch = width >= 1100 && path !== "/" && !path.startsWith("/explorar") && !path.startsWith("/buscar");

  const search = () => {
    const term = q.trim();
    router.push(term ? `/buscar?q=${encodeURIComponent(term)}` : "/buscar");
    setQ("");
  };

  return (
    <View style={[{ backgroundColor: t.nav, borderBottomWidth: 1, borderBottomColor: t.border, zIndex: 10 }, glass]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: tight ? 10 : 18, paddingHorizontal: tight ? 14 : 20, height: 60, maxWidth: PAGE_MAX, width: "100%", alignSelf: "center" }}>
        <Pressable onPress={() => router.navigate("/")} accessibilityRole="link" accessibilityLabel={tr("{name}, inicio", { name: BRAND.name })}>
          <Logo t={t} />
        </Pressable>
        <View style={{ flexDirection: "row", gap: 4 }}>
          {LINKS.map((l) => {
            const active = l.match(path);
            const Icon = l.icon;
            return (
              <Pressable
                key={l.href}
                accessibilityRole="link"
                onPress={() => router.navigate(l.href)}
                style={(st) => ({ 
                  flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8,
                  backgroundColor: active ? t.accentSoft : isHovered(st) ? t.raised : "transparent",
                })}
              >
                {!tight && <Icon color={active ? t.accent : t.muted} size={18} />}
                <Text style={{ color: active ? t.text : t.muted, fontWeight: active ? "700" : "500", fontSize: 14 }}>{l.label}</Text>
              </Pressable>
            );
          })}
        </View>
        {showSearch && <View style={{ flexGrow: 4, flexShrink: 1, flexBasis: 160, minWidth: 0, maxWidth: 380, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: t.bg, borderRadius: 999, borderWidth: 1, borderColor: t.border, paddingHorizontal: 14 }}>
          <SearchIcon color={t.muted} size={16} />
          <TextInput
            value={q}
            onChangeText={setQ}
            onSubmitEditing={search}
            placeholder={tr("Buscar cartas o sets…")}
            placeholderTextColor={t.muted}
            returnKeyType="search"
            style={{ flex: 1, minWidth: 0, color: t.text, paddingVertical: 9, fontSize: 14 }}
            accessibilityLabel={tr("Búsqueda rápida")}
          />
        </View>}
        <View style={{ flexGrow: 1 }} />
        <ThemePicker t={t} />
        <CurrencyToggle t={t} />
        <AlertsBell t={t} />
        <AccountMenu t={t} hideLogin={tight} />
      </View>
    </View>
  );
}

/** Botón de cuenta: entrar / crear cuenta, o el nombre con un menú (portafolio, salir). */
export function AccountMenu({ t, compact, hideLogin }: { t: Theme; compact?: boolean; hideLogin?: boolean }) {
  const { user, logout, ready } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  // Mientras se revisa la sesión guardada no se muestra "Entrar": antes parpadeaba aunque ya tuvieras sesión.
  if (!ready) return <View style={{ width: compact ? 64 : 150, marginRight: compact ? 12 : 0 }} />;
  if (!user) {
    return (
      <View style={{ flexDirection: "row", gap: 8, marginRight: compact ? 12 : 0 }}>
        {!compact && !hideLogin && (
          <Pressable onPress={() => router.push("/portafolio?modo=entrar")} style={{ paddingHorizontal: 10, paddingVertical: 7 }}>
            <Text style={{ color: t.text, fontWeight: "600", fontSize: 14 }}>{tr("Entrar")}</Text>
          </Pressable>
        )}
        <Pressable
          onPress={() => router.push("/portafolio?modo=registro")}
          style={{ ...holoFill(), borderRadius: 999, paddingHorizontal: compact ? 12 : 16, paddingVertical: 7 }}
        >
          <Text style={{ color: t.accentText, fontWeight: "700", fontSize: compact ? 12 : 14 }}>{compact ? tr("Entrar") : tr("Crear cuenta")}</Text>
        </Pressable>
      </View>
    );
  }

  const initial = (user.name || user.email).trim().charAt(0).toUpperCase();
  const item = (label: string, onPress: () => void) => (
    <Pressable
      onPress={() => { setOpen(false); onPress(); }}
      style={(st) => ({  paddingHorizontal: 14, paddingVertical: 10, backgroundColor: isHovered(st) ? t.raised : "transparent" })}
    >
      <Text style={{ color: t.text, fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ marginRight: compact ? 12 : 0 }}>
      <Pressable onPress={() => setOpen((v) => !v)} accessibilityLabel={tr("Menú de cuenta")} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ width: 32, height: 32, borderRadius: 16, ...holoFill(), alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: t.accentText, fontWeight: "800" }}>{initial}</Text>
        </View>
        {!compact && <Text style={{ color: t.text, fontWeight: "600", maxWidth: 140 }} numberOfLines={1}>{user.name || user.email} ▾</Text>}
      </Pressable>
      {open && (
        <View style={{
          position: "absolute", top: 40, right: 0, minWidth: 200, ...sheetStyle(t), borderRadius: 10, borderWidth: 1, borderColor: t.border,
          paddingVertical: 6, shadowColor: "#000", shadowOpacity: 0.18, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 8, zIndex: 20,
        }}>
          <Text style={{ color: t.muted, fontSize: 12, paddingHorizontal: 14, paddingVertical: 6 }} numberOfLines={1}>{user.email}</Text>
          {item(tr("Mi portafolio"), () => router.navigate("/portafolio"))}
          {item(tr("Alertas"), () => router.push("/alertas"))}
          {item(tr("Mi cuenta"), () => router.push("/cuenta"))}
          {item(tr("Buscar cartas"), () => router.navigate("/buscar"))}
          {item(tr("Planes"), () => router.push("/planes"))}
          {item(tr("Ayuda"), () => router.push("/ayuda"))}
          {item(tr("Cerrar sesión"), () => { logout(); })}
        </View>
      )}
    </View>
  );
}

// Barra translúcida con desenfoque en la web (efecto vidrio).
const glass = (Platform.OS === "web" ? { backdropFilter: "blur(24px) saturate(180%)" } : {}) as object;

/** Logo: una mini carta foil inclinada (igual que el ícono de la app) y el nombre de la marca con brillo holográfico en la segunda parte. */
export function Logo({ t, size = 20 }: { t: Theme; size?: number }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 9 }}>
      <View style={{ width: size * 0.62, height: size * 0.86, borderRadius: size * 0.14, transform: [{ rotate: "-10deg" }], ...holoFill() }} />
      <Text style={{ color: t.text, fontFamily: t.display, fontSize: size, letterSpacing: -0.6 }}>
        {BRAND.logo[0]}<Text style={holoText()}>{BRAND.logo[1]}</Text>
      </Text>
    </View>
  );
}
