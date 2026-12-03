import { useEffect, useState, type ReactNode } from "react";
import { Tabs } from "expo-router";
import { Platform, View } from "react-native";
import { CurrencyToggle } from "@/components/currency-toggle";
import { AccountMenu, Logo, useIsWide } from "@/components/top-nav";
import { ExploreIcon, PortfolioIcon, SearchIcon } from "@/components/icons";
import { useTheme } from "@/theme";

export default function TabsLayout() {
  const t = useTheme();
  const wide = useIsWide();
  return (
    <Tabs
      screenLayout={Platform.OS === "web" ? ({ children, navigation }) => <FocusGate navigation={navigation}>{children}</FocusGate> : undefined}
      screenOptions={{
        // Web ancha: el menú superior reemplaza encabezado y pestañas.
        headerShown: !wide,
        tabBarStyle: wide ? { display: "none" } : { backgroundColor: t.card, borderTopColor: t.border },
        headerStyle: { backgroundColor: t.card },
        headerShadowVisible: false,
        headerTitleStyle: { fontFamily: t.display },
        headerTintColor: t.text,
        headerRight: () => (
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <CurrencyToggle t={t} />
            <AccountMenu t={t} compact />
          </View>
        ),
        tabBarActiveTintColor: t.accent,
        tabBarInactiveTintColor: t.muted,
        sceneStyle: { backgroundColor: t.screen },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: "Explorar", headerTitle: () => <Logo t={t} size={19} />, tabBarIcon: ({ color }) => <ExploreIcon color={String(color)} /> }}
      />
      <Tabs.Screen
        name="buscar"
        options={{ title: "Buscar", tabBarIcon: ({ color }) => <SearchIcon color={String(color)} /> }}
      />
      <Tabs.Screen
        name="portafolio"
        options={{ title: "Portafolio", tabBarIcon: ({ color }) => <PortfolioIcon color={String(color)} /> }}
      />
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
