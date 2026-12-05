// Botón de paleta (menú de arriba y encabezado en celular): abre una ventana para elegir el tema del sitio.
// La elección se guarda en el navegador (ver ThemeProvider en theme.ts).
import { useState } from "react";
import { Modal, Platform, Pressable, ScrollView, Text, View, type ViewStyle } from "react-native";
import { PaletteIcon } from "@/components/icons";
import { THEME_LIST, sheetStyle, useThemeChoice, type Theme } from "@/theme";
import { tr } from "@/lib/i18n";

const isHovered = (state: object) => !!(state as { hovered?: boolean }).hovered;

/** Muestra del tema: el fondo de la página con sus tres manchas de color y un panel de vidrio encima. */
function Swatch({ th }: { th: Theme }) {
  const [a, b, c] = th.swatch;
  const bg = (Platform.OS === "web"
    ? { backgroundColor: th.base, backgroundImage: `radial-gradient(circle at 20% 25%, ${a}, transparent 60%), radial-gradient(circle at 85% 80%, ${b}, transparent 60%), radial-gradient(circle at 60% 45%, ${c}, transparent 55%)` }
    : { backgroundColor: th.accent }) as ViewStyle;
  return (
    <View style={[{ width: 52, height: 36, borderRadius: 10, overflow: "hidden", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "rgba(127,127,127,0.25)" }, bg]}>
      <View style={{ width: 30, height: 16, borderRadius: 5, backgroundColor: th.card, borderWidth: 1, borderColor: th.borderStrong }} />
    </View>
  );
}

export function ThemePicker({ t }: { t: Theme }) {
  const { setTheme } = useThemeChoice();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={tr("Cambiar tema")}
        style={(st) => ({ padding: 6, borderRadius: 999, marginRight: 10, backgroundColor: isHovered(st) ? t.raised : "transparent" })}
      >
        <PaletteIcon color={t.muted} size={20} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <Pressable
            onPress={() => {}}
            style={{ width: "100%", maxWidth: 380, maxHeight: "90%", ...sheetStyle(t), borderRadius: 20, borderWidth: 1, borderColor: t.border, paddingVertical: 16 }}
          >
            <Text style={{ color: t.text, fontFamily: t.display, fontSize: 18, paddingHorizontal: 18, marginBottom: 8 }}>{tr("Tema")}</Text>
            <ScrollView>
              <View accessibilityRole="radiogroup">
                {THEME_LIST.map((th) => {
                  const on = th.id === t.id;
                  return (
                    <Pressable
                      key={th.id}
                      accessibilityRole="radio"
                      aria-checked={on}
                      onPress={() => { setTheme(th.id); setOpen(false); }}
                      style={(st) => ({
                        flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 18, paddingVertical: 9,
                        backgroundColor: on ? t.accentSoft : isHovered(st) ? t.raised : "transparent",
                      })}
                    >
                      <Swatch th={th} />
                      <Text style={{ flex: 1, color: t.text, fontSize: 15, fontWeight: on ? "700" : "500" }}>{th.name}</Text>
                      {on && <Text style={{ color: t.accent, fontWeight: "800" }}>✓</Text>}
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}
