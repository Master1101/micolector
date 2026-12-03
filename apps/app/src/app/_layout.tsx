import { useEffect } from "react";
import { Stack, usePathname } from "expo-router";
import Head from "expo-router/head";
import { StatusBar } from "expo-status-bar";
import { InstallBanner } from "@/components/install-banner";
import { TopNav, useIsWide } from "@/components/top-nav";
import { trackView } from "@/lib/api";
import { AuthProvider } from "@/lib/auth";
import { CurrencyProvider } from "@/lib/currency";
import { registerServiceWorker } from "@/lib/pwa";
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
  useEffect(registerServiceWorker, []);
  const path = usePathname();
  useEffect(() => trackView(path), [path]);
  return (
    <>
      <Head>
        <title>MiColector · Precios de cartas TCG</title>
        <meta name="description" content="Precios semanales de cartas y producto sellado de Pokémon, Magic, Yu-Gi-Oh!, One Piece y más. Lleva el valor de tu colección en pesos o dólares." />
        <meta property="og:title" content="MiColector · Precios de cartas TCG" />
        <meta property="og:description" content="Consulta precios de cartas coleccionables y sigue el valor de tu colección." />
        <link rel="manifest" href="/manifest.webmanifest" />
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
      </Head>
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
        <Stack.Screen name="escanear" options={{ title: "Escanear carta" }} />
        <Stack.Screen name="lote" options={{ title: "Agregar en lote" }} />
        <Stack.Screen name="planes" options={{ title: "Planes" }} />
        <Stack.Screen name="privacidad" options={{ title: "Aviso de privacidad" }} />
        <Stack.Screen name="terminos" options={{ title: "Términos de uso" }} />
      </Stack>
      <InstallBanner bottom={wide ? 16 : 72} />
    </>
  );
}
