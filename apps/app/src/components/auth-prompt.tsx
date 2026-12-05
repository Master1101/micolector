// Aviso para crear cuenta: aparece cuando alguien sin sesión intenta guardar cartas en el portafolio.
import { Modal, Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { PortfolioIcon } from "@/components/icons";
import { type Theme, holoFill, sheetStyle } from "@/theme";
import { tr } from "@/lib/i18n";

export function AuthPrompt({ t, visible, onClose, message }: { t: Theme; visible: boolean; onClose: () => void; message?: string }) {
  const router = useRouter();
  const go = (modo: "registro" | "entrar") => {
    onClose();
    router.push(`/portafolio?modo=${modo}`);
  };
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center", padding: 16 }}>
        {/* Tocar dentro de la tarjeta no la cierra */}
        <Pressable onPress={() => {}} style={{
          width: "100%", maxWidth: 380, ...sheetStyle(t), borderRadius: 16, borderWidth: 1, borderColor: t.border, padding: 20, gap: 12,
        }}>
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: t.bg, alignItems: "center", justifyContent: "center" }}>
            <PortfolioIcon color={t.accent} />
          </View>
          <Text style={{ color: t.text, fontFamily: t.display, fontSize: 20, fontWeight: "700" }}>{tr("Crea tu cuenta gratis")}</Text>
          <Text style={{ color: t.muted, fontSize: 14 }}>
            {message ?? tr("Para guardar cartas en tu portafolio necesitas una cuenta. Así ves cuánto vale tu colección cada semana.")}
          </Text>
          <Pressable onPress={() => go("registro")} style={{ ...holoFill(), borderRadius: 10, paddingVertical: 12, alignItems: "center" }}>
            <Text style={{ color: t.accentText, fontWeight: "700", fontSize: 15 }}>{tr("Crear cuenta")}</Text>
          </Pressable>
          <Pressable onPress={() => go("entrar")} style={{ borderWidth: 1, borderColor: t.border, borderRadius: 10, paddingVertical: 12, alignItems: "center" }}>
            <Text style={{ color: t.text, fontWeight: "600", fontSize: 15 }}>{tr("Ya tengo cuenta")}</Text>
          </Pressable>
          <Pressable onPress={onClose} style={{ alignItems: "center", paddingVertical: 4 }}>
            <Text style={{ color: t.muted }}>{tr("Ahora no")}</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
