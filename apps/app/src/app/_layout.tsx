import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { AuthProvider } from "@/lib/auth";
import { CurrencyProvider } from "@/lib/currency";
import { useTheme } from "@/theme";

export default function RootLayout() {
  const t = useTheme();
  return (
    <AuthProvider>
    <CurrencyProvider>
      <StatusBar style="auto" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: t.card },
          headerTintColor: t.text,
          contentStyle: { backgroundColor: t.bg },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="card/[id]" options={{ title: "Carta" }} />
        <Stack.Screen name="set/[id]" options={{ title: "Set" }} />
      </Stack>
    </CurrencyProvider>
    </AuthProvider>
  );
}
