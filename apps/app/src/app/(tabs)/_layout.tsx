import { Tabs } from "expo-router";
import { View } from "react-native";
import { CurrencyToggle } from "@/components/currency-toggle";
import { AccountMenu, Logo, useIsWide } from "@/components/top-nav";
import { ExploreIcon, PortfolioIcon, SearchIcon } from "@/components/icons";
import { useTheme } from "@/theme";

export default function TabsLayout() {
  const t = useTheme();
  const wide = useIsWide();
  return (
    <Tabs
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
