// Menú superior para la web en pantallas anchas: logo, secciones, búsqueda rápida, moneda y cuenta.
// En celular y pantallas angostas se usa la barra de pestañas de abajo.
import { useState } from "react";
import { Platform, Pressable, Text, TextInput, useWindowDimensions, View } from "react-native";
import { usePathname, useRouter } from "expo-router";
import { CurrencyToggle } from "@/components/currency-toggle";
import { CameraIcon, ExploreIcon, PortfolioIcon, SearchIcon } from "@/components/icons";
import { useAuth } from "@/lib/auth";
import { useTheme, type Theme } from "@/theme";

// react-native-web agrega "hovered" al estado de Pressable (no viene en los tipos de React Native).
const isHovered = (state: object) => !!(state as { hovered?: boolean }).hovered;

/** Web en pantalla ancha: menú arriba en lugar de pestañas abajo. */
export function useIsWide() {
  const { width } = useWindowDimensions();
  return Platform.OS === "web" && width >= 820;
}

const LINKS = [
  { href: "/", label: "Explorar", icon: ExploreIcon, match: (p: string) => p === "/" },
  { href: "/buscar", label: "Buscar", icon: SearchIcon, match: (p: string) => p.startsWith("/buscar") || p.startsWith("/set") || p.startsWith("/card") },
  { href: "/escanear", label: "Escanear", icon: CameraIcon, match: (p: string) => p.startsWith("/escanear") },
  { href: "/portafolio", label: "Portafolio", icon: PortfolioIcon, match: (p: string) => p.startsWith("/portafolio") },
] as const;

export function TopNav() {
  const t = useTheme();
  const router = useRouter();
  const path = usePathname();
  const [q, setQ] = useState("");

  const search = () => {
    const term = q.trim();
    router.push(term ? `/buscar?q=${encodeURIComponent(term)}` : "/buscar");
    setQ("");
  };

  return (
    <View style={{ backgroundColor: t.card, borderBottomWidth: 1, borderBottomColor: t.border, zIndex: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 18, paddingHorizontal: 20, height: 60, maxWidth: 1240, width: "100%", alignSelf: "center" }}>
        <Pressable onPress={() => router.push("/")} accessibilityRole="link" accessibilityLabel="MiColector, inicio">
          <Text style={{ color: t.text, fontSize: 20, fontWeight: "900", letterSpacing: -0.5 }}>
            Mi<Text style={{ color: t.accent }}>Colector</Text>
          </Text>
        </Pressable>
        <View style={{ flexDirection: "row", gap: 4 }}>
          {LINKS.map((l) => {
            const active = l.match(path);
            const Icon = l.icon;
            return (
              <Pressable
                key={l.href}
                accessibilityRole="link"
                onPress={() => router.push(l.href)}
                style={(st) => ({ 
                  flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8,
                  backgroundColor: active || isHovered(st) ? t.bg : "transparent",
                })}
              >
                <Icon color={active ? t.accent : t.muted} size={18} />
                <Text style={{ color: active ? t.text : t.muted, fontWeight: active ? "700" : "500", fontSize: 14 }}>{l.label}</Text>
              </Pressable>
            );
          })}
        </View>
        <View style={{ flex: 1, maxWidth: 420, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: t.bg, borderRadius: 10, borderWidth: 1, borderColor: t.border, paddingHorizontal: 10 }}>
          <SearchIcon color={t.muted} size={16} />
          <TextInput
            value={q}
            onChangeText={setQ}
            onSubmitEditing={search}
            placeholder="Busca cartas, sets o sellado y presiona Enter"
            placeholderTextColor={t.muted}
            returnKeyType="search"
            style={{ flex: 1, color: t.text, paddingVertical: 8, fontSize: 14 }}
            accessibilityLabel="Búsqueda rápida"
          />
        </View>
        <View style={{ flex: 1 }} />
        <CurrencyToggle t={t} />
        <AccountMenu t={t} />
      </View>
    </View>
  );
}

/** Botón de cuenta: entrar / crear cuenta, o el nombre con un menú (portafolio, salir). */
export function AccountMenu({ t, compact }: { t: Theme; compact?: boolean }) {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  if (!user) {
    return (
      <View style={{ flexDirection: "row", gap: 8, marginRight: compact ? 12 : 0 }}>
        {!compact && (
          <Pressable onPress={() => router.push("/portafolio?modo=entrar")} style={{ paddingHorizontal: 10, paddingVertical: 7 }}>
            <Text style={{ color: t.text, fontWeight: "600", fontSize: 14 }}>Entrar</Text>
          </Pressable>
        )}
        <Pressable
          onPress={() => router.push("/portafolio?modo=registro")}
          style={{ backgroundColor: t.accent, borderRadius: 8, paddingHorizontal: compact ? 10 : 14, paddingVertical: 7 }}
        >
          <Text style={{ color: t.accentText, fontWeight: "700", fontSize: compact ? 12 : 14 }}>{compact ? "Entrar" : "Crear cuenta"}</Text>
        </Pressable>
      </View>
    );
  }

  const initial = (user.name || user.email).trim().charAt(0).toUpperCase();
  const item = (label: string, onPress: () => void) => (
    <Pressable
      onPress={() => { setOpen(false); onPress(); }}
      style={(st) => ({  paddingHorizontal: 14, paddingVertical: 10, backgroundColor: isHovered(st) ? t.bg : "transparent" })}
    >
      <Text style={{ color: t.text, fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ marginRight: compact ? 12 : 0 }}>
      <Pressable onPress={() => setOpen((v) => !v)} accessibilityLabel="Menú de cuenta" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: t.accent, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: t.accentText, fontWeight: "800" }}>{initial}</Text>
        </View>
        {!compact && <Text style={{ color: t.text, fontWeight: "600", maxWidth: 140 }} numberOfLines={1}>{user.name || user.email} ▾</Text>}
      </Pressable>
      {open && (
        <View style={{
          position: "absolute", top: 40, right: 0, minWidth: 200, backgroundColor: t.card, borderRadius: 10, borderWidth: 1, borderColor: t.border,
          paddingVertical: 6, shadowColor: "#000", shadowOpacity: 0.18, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 8, zIndex: 20,
        }}>
          <Text style={{ color: t.muted, fontSize: 12, paddingHorizontal: 14, paddingVertical: 6 }} numberOfLines={1}>{user.email}</Text>
          {item("Mi portafolio", () => router.push("/portafolio"))}
          {item("Buscar cartas", () => router.push("/buscar"))}
          {item("Planes", () => router.push("/planes"))}
          {item("Aviso de privacidad", () => router.push("/privacidad"))}
          {item("Cerrar sesión", () => { logout(); })}
        </View>
      )}
    </View>
  );
}
