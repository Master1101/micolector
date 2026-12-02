import { Tabs } from "expo-router";
import { CurrencyToggle } from "@/components/currency-toggle";
import { ExploreIcon, PortfolioIcon, SearchIcon } from "@/components/icons";
import { useTheme } from "@/theme";

export default function TabsLayout() {
  const t = useTheme();
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: t.card },
        headerTintColor: t.text,
        headerRight: () => <CurrencyToggle t={t} />,
        tabBarStyle: { backgroundColor: t.card, borderTopColor: t.border },
        tabBarActiveTintColor: t.accent,
        tabBarInactiveTintColor: t.muted,
        sceneStyle: { backgroundColor: t.bg },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: "Explorar", tabBarIcon: ({ color }) => <ExploreIcon color={String(color)} /> }}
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
