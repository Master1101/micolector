import { useEffect } from "react";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, usePathname } from "expo-router";
import Head from "expo-router/head";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import { Platform, Pressable, Text, View } from "react-native";
import { BottomNav } from "@/components/bottom-nav";
import { HeaderBack } from "@/components/header-back";
import { InstallBanner } from "@/components/install-banner";
import { TopNav, useIsWide } from "@/components/top-nav";
import { reportError, trackView, watchErrors } from "@/lib/api";
import { NAV_WIDE } from "@/lib/layout";
import { AuthProvider } from "@/lib/auth";
import { CurrencyProvider } from "@/lib/currency";
import { registerServiceWorker } from "@/lib/pwa";
import { NotifyRunner } from "@/components/alerts-bell";
import { installWebZoom } from "@/lib/web-zoom";
import { ThemeProvider as AppThemeProvider, useTheme, type Theme } from "@/theme";
import { BRAND } from "@/lib/brand";
import { LangProvider, tr } from "@/lib/i18n";

export default function RootLayout() {
  return (
    <AppThemeProvider>
    <LangProvider>
      <AuthProvider>
        <CurrencyProvider>
          <RootStack />
        </CurrencyProvider>
      </AuthProvider>
    </LangProvider>
    </AppThemeProvider>
  );
}

/**
 * Si una pantalla truena, Expo Router muestra esto en vez de una página en blanco, y el error se reporta.
 * https://docs.expo.dev/router/error-handling/
 */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  const t = useTheme();
  useEffect(() => reportError(error), [error]);
  return (
    <View style={{ flex: 1, backgroundColor: t.base, alignItems: "center", justifyContent: "center", padding: 24, gap: 14 }}>
      <Text style={{ color: t.text, fontSize: 20, fontWeight: "700", textAlign: "center" }}>{tr("Algo salió mal")}</Text>
      <Text style={{ color: t.muted, fontSize: 15, textAlign: "center", maxWidth: 420 }}>
        {tr("Ya nos llegó el aviso del error. Intenta de nuevo; si sigue pasando, escríbenos desde Ayuda.")}
      </Text>
      <Pressable
        onPress={() => { retry(); }}
        accessibilityRole="button"
        style={{ backgroundColor: t.accent, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 10 }}
      >
        <Text style={{ color: t.accentText, fontWeight: "700" }}>{tr("Reintentar")}</Text>
      </Pressable>
      {Platform.OS === "web" ? (
        <Pressable onPress={() => { if (typeof location !== "undefined") location.href = "/"; }} accessibilityRole="link">
          <Text style={{ color: t.accent }}>{tr("Ir al inicio")}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

// Pantallas anchas: todo crece en proporción (ver lib/web-zoom.ts). Antes del primer render.
installWebZoom();

function RootStack() {
  const t = useTheme();
  const wide = useIsWide();
  // En la web ancha todas las pantallas comparten el menú superior; en celular, encabezado normal y pestañas abajo.
  const nav = wide ? { header: () => <TopNav /> } : {};
  useEffect(registerServiceWorker, []);
  useEffect(watchErrors, []);
  // La fuente de títulos se carga en segundo plano: el texto aparece de inmediato y cambia al estar lista.
  // Space Grotesk 700 solo con letras latinas (pesa la mitad que la completa; ver assets/fonts).
  useFonts({ SpaceGrotesk_700Bold: require("../../assets/fonts/SpaceGrotesk-700-latin.ttf") });
  useEffect(() => injectWebStyles(t), [t]);
  const path = usePathname();
  useEffect(() => trackView(path), [path]);
  // Colores de la navegación (fondos, encabezados, pestañas) con el tema elegido.
  const baseNav = t.light ? DefaultTheme : DarkTheme;
  const navTheme = {
    ...baseNav,
    dark: !t.light,
    colors: { ...baseNav.colors, background: t.screen, card: t.card, text: t.text, border: t.border, primary: t.accent },
  };
  return (
    <ThemeProvider value={navTheme}>
      <Head>
        <title>{`${BRAND.name} · ${tr(BRAND.tagline)}`}</title>
        <meta name="description" content={tr("Precios semanales de cartas y producto sellado de Pokémon, Magic, Yu-Gi-Oh!, One Piece y más. Lleva el valor de tu colección en pesos o dólares.")} />
        <meta property="og:title" content={`${BRAND.name} · ${tr(BRAND.tagline)}`} />
        <meta property="og:description" content={tr("Consulta precios de cartas coleccionables y sigue el valor de tu colección.")} />
        <link rel="manifest" href="/manifest.webmanifest" />
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
        <meta name="theme-color" content={t.base} />
      </Head>
      <StatusBar style={t.light ? "dark" : "light"} />
      <View style={{ flex: 1 }}>
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: t.glass ? t.navSolid : t.card },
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
        <Stack.Screen name="card/[id]" options={{ title: tr("Carta") }} />
        <Stack.Screen name="set/[id]" options={{ title: tr("Set") }} />
        <Stack.Screen name="escanear" options={{ title: tr("Escanear carta") }} />
        <Stack.Screen name="lote" options={{ title: tr("Agregar en lote") }} />
        <Stack.Screen name="planes" options={{ title: tr("Planes") }} />
        <Stack.Screen name="privacidad" options={{ title: tr("Aviso de privacidad") }} />
        <Stack.Screen name="terminos" options={{ title: tr("Términos de uso") }} />
        <Stack.Screen name="cuenta" options={{ title: tr("Mi cuenta") }} />
        <Stack.Screen name="alertas" options={{ title: tr("Alertas") }} />
        <Stack.Screen name="ayuda" options={{ title: tr("Ayuda") }} />
        <Stack.Screen name="restablecer" options={{ title: tr("Nueva contraseña") }} />
        <Stack.Screen name="olvide" options={{ title: tr("Olvidé mi contraseña") }} />
      </Stack>
      <InstallBanner bottom={16} />
      <NotifyRunner />
      </View>
      {/* Celular y ventanas angostas: barra de abajo siempre visible, en todas las pantallas. */}
      {!wide && <BottomNav />}
    </ThemeProvider>
  );
}

/**
 * Detalles que solo existen en la web: fondo de la página (brillo Holo o manchas de color de los temas de vidrio),
 * selección de texto, barras de desplazamiento y un pequeño "levantar" de las cartas al pasar el mouse
 * (las ligas de cartas son <a> con una <img>). Se reescribe al cambiar de tema.
 */
function injectWebStyles(t: Theme) {
  if (Platform.OS !== "web" || typeof document === "undefined") return;
  const [b1, b2, b3] = t.blobs;
  // Holo: dos brillos suaves fijos. Vidrio: tres manchas grandes y difuminadas que flotan despacio detrás de todo.
  const scene = t.glass
    ? `
    body::before {
      content: ""; position: fixed; inset: -12%; z-index: -1; pointer-events: none;
      background:
        radial-gradient(45% 50% at 10% 8%, ${b1}, transparent 72%),
        radial-gradient(40% 46% at 94% 92%, ${b2}, transparent 72%),
        radial-gradient(34% 38% at 58% 50%, ${b3}, transparent 72%);
      opacity: ${t.light ? 0.6 : 0.55};
      filter: blur(60px);
      animation: blob-float 24s ease-in-out infinite;
      will-change: transform;
    }
    @keyframes blob-float {
      0%, 100% { transform: translate(0, 0) scale(1); }
      33% { transform: translate(2.5%, -2.5%) scale(1.04); }
      66% { transform: translate(-2%, 2%) scale(0.97); }
    }
    @media (prefers-reduced-motion: reduce) { body::before { animation: none; } }`
    : `
    body {
      background-image:
        radial-gradient(900px 520px at 8% -8%, ${b1}, transparent 62%),
        radial-gradient(760px 460px at 100% 0%, ${b2}, transparent 60%);
      background-attachment: fixed;
    }`;
  const css = `
    html { background-color: ${t.base}; }
    /* body sin color propio: así las manchas del fondo (body::before, z-index -1) quedan sobre el color de html. */
    html, body { color-scheme: ${t.light ? "light" : "dark"}; }
    body { background-color: transparent; }
    /* Alto real de la pantalla en celular (sin la barra del navegador): así la barra de abajo no queda tapada. */
    @supports (height: 100dvh) { html, body, #root { height: 100dvh; } }
    /* Con zoom (pantallas anchas, lib/web-zoom.ts) el alto de la pantalla se divide para no salirse. */
    html, body, #root { height: calc(100vh / var(--page-zoom, 1)); }
    @supports (height: 100dvh) { html, body, #root { height: calc(100dvh / var(--page-zoom, 1)); } }
    /* En celular y ventanas angostas las listas no muestran barra de desplazamiento: no roba ancho a las cuadrículas. */
    @media (max-width: ${NAV_WIDE - 1}px) {
      * { scrollbar-width: none; }
      *::-webkit-scrollbar { display: none; }
    }
    body { -webkit-font-smoothing: antialiased; }
    ${scene}
    ::selection { background: ${t.accent}; color: ${t.accentText}; }
    * { scrollbar-color: ${t.border} transparent; scrollbar-width: thin; }
    input, textarea { outline: none; }
    input:focus-visible, textarea:focus-visible, [role="button"]:focus-visible, a:focus-visible {
      outline: 2px solid ${t.accent}; outline-offset: 2px; border-radius: 8px;
    }
    a img { transition: transform .18s ease, filter .18s ease; }
    a:hover img { transform: translateY(-2px) scale(1.04); filter: drop-shadow(0 8px 14px ${t.glow}); }
    @media (prefers-reduced-motion: reduce) { a img { transition: none; } a:hover img { transform: none; } }
  `;
  // viewport-fit=cover deja leer el área segura del iPhone (env(safe-area-inset-bottom)) para la barra de abajo.
  const vp = document.querySelector('meta[name="viewport"]');
  if (vp && !/viewport-fit/.test(vp.getAttribute("content") ?? "")) vp.setAttribute("content", `${vp.getAttribute("content")}, viewport-fit=cover`);
  let style = document.getElementById("holo-css");
  if (!style) {
    style = document.createElement("style");
    style.id = "holo-css";
    document.head.appendChild(style);
  }
  style.textContent = css;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", t.base);
}
