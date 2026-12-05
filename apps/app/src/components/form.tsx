// Piezas de formulario compartidas por Mi cuenta y Ayuda: tarjeta, campo, botones y avisos.
import { useState, type ReactNode } from "react";
import { Pressable, Text, TextInput, View, type TextInputProps } from "react-native";
import { holoFill, type Theme } from "@/theme";
import { tr } from "@/lib/i18n";

export function Section({ t, title, desc, children, danger }: { t: Theme; title: string; desc?: string; children: ReactNode; danger?: boolean }) {
  return (
    <View style={{ backgroundColor: t.card, borderRadius: 16, borderWidth: 1, borderColor: danger ? "rgba(255,111,142,0.45)" : t.border, padding: 18, gap: 10 }}>
      <Text style={{ color: danger ? t.down : t.text, fontFamily: t.display, fontSize: 18, fontWeight: "700" }}>{title}</Text>
      {desc ? <Text style={{ color: t.muted, fontSize: 14, lineHeight: 20 }}>{desc}</Text> : null}
      {children}
    </View>
  );
}

export function Field({ t, label, password, ...props }: { t: Theme; label: string; password?: boolean } & TextInputProps) {
  const [show, setShow] = useState(false);
  return (
    <View style={{ gap: 5 }}>
      <Text style={{ color: t.text, fontSize: 13, fontWeight: "600" }}>{label}</Text>
      <View>
        <TextInput
          placeholderTextColor={t.muted}
          secureTextEntry={password && !show}
          autoCapitalize={password ? "none" : props.autoCapitalize}
          accessibilityLabel={label}
          {...props}
          style={[{
            color: t.text, backgroundColor: t.bg, borderWidth: 1, borderColor: t.border, borderRadius: 10,
            paddingHorizontal: 12, paddingVertical: 11, fontSize: 16, paddingRight: password ? 84 : 12,
          }, props.multiline ? { minHeight: 130, textAlignVertical: "top" } : null, props.style]}
        />
        {password && (
          <Pressable onPress={() => setShow((v) => !v)} hitSlop={8} accessibilityLabel={show ? tr("Ocultar contraseña") : tr("Mostrar contraseña")}
            style={{ position: "absolute", right: 12, top: 0, bottom: 0, justifyContent: "center" }}>
            <Text style={{ color: t.accent, fontSize: 13, fontWeight: "600" }}>{show ? tr("Ocultar") : tr("Mostrar")}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

export function Button({ t, label, onPress, busy, kind = "primary" }: { t: Theme; label: string; onPress: () => void; busy?: boolean; kind?: "primary" | "secondary" | "danger" }) {
  const bg = kind === "primary" ? holoFill() : kind === "danger" ? { backgroundColor: t.down } : { borderWidth: 1, borderColor: t.border, backgroundColor: t.bg };
  return (
    <Pressable onPress={onPress} disabled={busy} accessibilityRole="button"
      style={{ ...bg, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 11, alignItems: "center", alignSelf: "flex-start", opacity: busy ? 0.6 : 1 }}>
      <Text style={{ color: kind === "secondary" ? t.text : t.accentText, fontWeight: "700", fontSize: 15 }}>{busy ? tr("Un momento…") : label}</Text>
    </Pressable>
  );
}

export function Notice({ t, msg }: { t: Theme; msg: { ok: boolean; text: string } | null }) {
  if (!msg) return null;
  return <Text style={{ color: msg.ok ? t.up : t.down, fontSize: 14 }}>{msg.text}</Text>;
}
