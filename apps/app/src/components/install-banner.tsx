// Aviso para instalar la web como app en el celular (Android: botón; iPhone: instrucciones). Se puede cerrar.
import { useEffect, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { isIos, isStandalone, useInstallPrompt } from "@/lib/pwa";
import { useTheme, holoFill, sheetStyle } from "@/theme";
import { BRAND } from "@/lib/brand";
import { tr } from "@/lib/i18n";

const KEY = "micolector.installBanner";

function dismissed() {
  try { return localStorage.getItem(KEY) === "cerrado"; } catch { return false; }
}

export function InstallBanner({ bottom = 16 }: { bottom?: number }) {
  const t = useTheme();
  const { canPrompt, install } = useInstallPrompt();
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    // Se decide después de montar (en el servidor no hay window) y solo en pantallas de celular.
    setHidden(Platform.OS !== "web" || isStandalone() || dismissed() || window.innerWidth > 900);
  }, []);

  const ios = Platform.OS === "web" && isIos();
  if (hidden || (!canPrompt && !ios)) return null;

  const close = () => {
    try { localStorage.setItem(KEY, "cerrado"); } catch {}
    setHidden(true);
  };

  return (
    <View
      accessibilityRole="alert"
      style={{
        position: "absolute", left: 12, right: 12, bottom, zIndex: 50,
        ...sheetStyle(t), borderColor: t.border, borderWidth: 1, borderRadius: 14, padding: 12,
        flexDirection: "row", alignItems: "center", gap: 10,
        shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 4 },
      }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: t.text, fontWeight: "700" }}>{tr("Instala {name}", { name: BRAND.name })}</Text>
        <Text style={{ color: t.muted, fontSize: 13 }}>
          {canPrompt
            ? tr("Tenla en tu pantalla de inicio, como una app.")
            : tr("En Safari toca Compartir y luego \"Agregar a inicio\".")}
        </Text>
      </View>
      {canPrompt && (
        <Pressable
          onPress={() => install().then(close)}
          style={{ ...holoFill(), borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9 }}
        >
          <Text style={{ color: t.accentText, fontWeight: "700" }}>{tr("Instalar")}</Text>
        </Pressable>
      )}
      <Pressable onPress={close} accessibilityLabel={tr("Cerrar aviso")} style={{ padding: 6 }}>
        <Text style={{ color: t.muted, fontSize: 16 }}>✕</Text>
      </Pressable>
    </View>
  );
}
