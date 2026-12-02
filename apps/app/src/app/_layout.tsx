import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { TopNav, useIsWide } from "@/components/top-nav";
import { AuthProvider } from "@/lib/auth";
import { CurrencyProvider } from "@/lib/currency";
import { useTheme } from "@/theme";

export default function RootLayout() {
  return (
    <AuthProvider>
      <CurrencyProvider>
        <RootStack />
      </CurrencyProvider>
    </AuthProvider>
  );
}

function RootStack() {
  const t = useTheme();
  const wide = useIsWide();
  // En la web ancha todas las pantallas comparten el menú superior; en celular, encabezado normal y pestañas abajo.
  const nav = wide ? { header: () => <TopNav /> } : {};
  return (
    <>
      <StatusBar style="auto" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: t.card },
          headerTintColor: t.text,
          contentStyle: { backgroundColor: t.bg },
          ...nav,
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: wide }} />
        <Stack.Screen name="card/[id]" options={{ title: "Carta" }} />
        <Stack.Screen name="set/[id]" options={{ title: "Set" }} />
      </Stack>
    </>
  );
}
