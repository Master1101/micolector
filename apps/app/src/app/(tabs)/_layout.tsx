import { useEffect, useState, type ReactNode } from "react";
import { Tabs } from "expo-router";
import { Platform, View } from "react-native";
import { AlertsBell } from "@/components/alerts-bell";
import { CurrencyToggle } from "@/components/currency-toggle";
import { ThemePicker } from "@/components/theme-picker";
import { AccountMenu, Logo, useIsWide } from "@/components/top-nav";
import { useTheme } from "@/theme";
import { tr } from "@/lib/i18n";

export default function TabsLayout() {
  const t = useTheme();
  const wide = useIsWide();
  return (
    <Tabs
      screenLayout={Platform.OS === "web" ? ({ children, navigation }) => <FocusGate navigation={navigation}>{children}</FocusGate> : undefined}
      // La barra de abajo es BottomNav (en el _layout de la raíz): así también se ve en cartas, sets y cuenta.
      tabBar={() => null}
      screenOptions={{
        // Web ancha: el menú superior reemplaza encabezado y pestañas.
        headerShown: !wide,
        headerStyle: { backgroundColor: t.glass ? t.navSolid : t.card },
        headerShadowVisible: false,
        headerTitleStyle: { fontFamily: t.display },
        headerTintColor: t.text,
        headerRight: () => (
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <ThemePicker t={t} />
            <CurrencyToggle t={t} />
            <AlertsBell t={t} compact />
            <AccountMenu t={t} compact />
          </View>
        ),
        sceneStyle: { backgroundColor: t.screen },
      }}
    >
      <Tabs.Screen name="index" options={{ title: tr("Inicio"), headerTitle: () => <Logo t={t} size={19} /> }} />
      <Tabs.Screen name="explorar" options={{ title: tr("Explorar") }} />
      <Tabs.Screen name="buscar" options={{ title: tr("Buscar") }} />
      <Tabs.Screen name="portafolio" options={{ title: tr("Portafolio") }} />
    </Tabs>
  );
}

/**
 * En web las pantallas son transparentes (dejan ver el brillo del fondo). Al cambiar rápido de sección,
 * la pestaña anterior a veces no se oculta y quedaban dos o tres pantallas encimadas: aquí se oculta
 * cualquier pestaña que no sea la activa.
 */
type FocusNav = { isFocused: () => boolean; addListener: (e: "focus" | "blur", cb: () => void) => () => void };
function FocusGate({ navigation, children }: { navigation: FocusNav; children: ReactNode }) {
  const [focused, setFocused] = useState(() => navigation.isFocused());
  useEffect(() => {
    const on = navigation.addListener("focus", () => setFocused(true));
    const off = navigation.addListener("blur", () => setFocused(false));
    setFocused(navigation.isFocused());
    return () => { on(); off(); };
  }, [navigation]);
  return <View style={{ flex: 1, display: focused ? "flex" : "none" }}>{children}</View>;
}
