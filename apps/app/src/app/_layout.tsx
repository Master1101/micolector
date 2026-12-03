import { useEffect } from "react";
import { DarkTheme, Stack, ThemeProvider, usePathname } from "expo-router";
import Head from "expo-router/head";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import { Platform } from "react-native";
import { SpaceGrotesk_700Bold } from "@expo-google-fonts/space-grotesk/700Bold";
import { HeaderBack } from "@/components/header-back";
import { InstallBanner } from "@/components/install-banner";
import { TopNav, useIsWide } from "@/components/top-nav";
import { trackView } from "@/lib/api";
import { AuthProvider } from "@/lib/auth";
import { CurrencyProvider } from "@/lib/currency";
import { registerServiceWorker } from "@/lib/pwa";
import { useTheme, type Theme } from "@/theme";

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
  // La fuente de títulos se carga en segundo plano: el texto aparece de inmediato y cambia al estar lista.
  useFonts({ SpaceGrotesk_700Bold });
  useEffect(() => injectWebStyles(t), [t]);
  const path = usePathname();
  useEffect(() => trackView(path), [path]);
  // Colores de la navegación (fondos, encabezados, pestañas) con el tema Holo.
  const navTheme = {
    ...DarkTheme,
    colors: { ...DarkTheme.colors, background: t.screen, card: t.card, text: t.text, border: t.border, primary: t.accent },
  };
  return (
    <ThemeProvider value={navTheme}>
      <Head>
        <title>MiColector · Precios de cartas TCG</title>
        <meta name="description" content="Precios semanales de cartas y producto sellado de Pokémon, Magic, Yu-Gi-Oh!, One Piece y más. Lleva el valor de tu colección en pesos o dólares." />
        <meta property="og:title" content="MiColector · Precios de cartas TCG" />
        <meta property="og:description" content="Consulta precios de cartas coleccionables y sigue el valor de tu colección." />
        <link rel="manifest" href="/manifest.webmanifest" />
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
        <meta name="theme-color" content={t.bg} />
      </Head>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: t.card },
          headerTintColor: t.text,
          headerTitleStyle: { fontFamily: t.display },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: t.screen },
          // En web las pantallas son transparentes (dejan ver el brillo del fondo): sin animación de cambio,
          // así nunca quedan dos pantallas encimadas al dar clic rápido entre secciones.
          ...(Platform.OS === "web" ? { animation: "none" as const } : {}),
          // Web en celular: siempre hay cómo salir, aunque la página se abra desde un link (ver header-back.tsx).
          ...(Platform.OS === "web" ? { headerLeft: (p: { canGoBack?: boolean; tintColor?: unknown }) => <HeaderBack {...p} /> } : {}),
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
        <Stack.Screen name="cuenta" options={{ title: "Mi cuenta" }} />
        <Stack.Screen name="ayuda" options={{ title: "Ayuda" }} />
        <Stack.Screen name="restablecer" options={{ title: "Nueva contraseña" }} />
        <Stack.Screen name="olvide" options={{ title: "Olvidé mi contraseña" }} />
      </Stack>
      <InstallBanner bottom={wide ? 16 : 72} />
    </ThemeProvider>
  );
}

/**
 * Detalles que solo existen en la web: brillo de fondo, selección de texto, barras de desplazamiento,
 * y un pequeño "levantar" de las cartas al pasar el mouse (las ligas de cartas son <a> con una <img>).
 */
function injectWebStyles(t: Theme) {
  if (Platform.OS !== "web" || typeof document === "undefined" || document.getElementById("holo-css")) return;
  const css = `
    html, body { background-color: ${t.bg}; color-scheme: dark; }
    body {
      background-image:
        radial-gradient(900px 520px at 8% -8%, rgba(179,157,255,0.16), transparent 62%),
        radial-gradient(760px 460px at 100% 0%, rgba(110,242,224,0.08), transparent 60%);
      background-attachment: fixed;
      -webkit-font-smoothing: antialiased;
    }
    ::selection { background: ${t.accent}; color: ${t.accentText}; }
    * { scrollbar-color: ${t.border} transparent; scrollbar-width: thin; }
    input, textarea { outline: none; }
    input:focus-visible, textarea:focus-visible, [role="button"]:focus-visible, a:focus-visible {
      outline: 2px solid ${t.accent}; outline-offset: 2px; border-radius: 8px;
    }
    a img { transition: transform .18s ease, filter .18s ease; }
    a:hover img { transform: translateY(-2px) scale(1.04); filter: drop-shadow(0 8px 14px rgba(179,157,255,0.28)); }
    @media (prefers-reduced-motion: reduce) { a img { transition: none; } a:hover img { transform: none; } }
  `;
  const style = document.createElement("style");
  style.id = "holo-css";
  style.textContent = css;
  document.head.appendChild(style);
}
