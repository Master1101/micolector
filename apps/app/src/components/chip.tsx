import { Pressable, Text } from "react-native";
import type { Theme } from "@/theme";
import { pressed } from "@/lib/a11y";

export function Chip({ t, label, active, onPress }: { t: Theme; label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      {...pressed(active)}
      style={{
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: active ? t.accent : t.border,
        backgroundColor: active ? t.accent : t.card,
      }}
    >
      <Text style={{ color: active ? t.accentText : t.text, fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}

/** Insignia de cambio semanal: verde si sube, rojo si baja. */
export function ChangeBadge({ t, value }: { t: Theme; value: number | null }) {
  if (value === null || value === undefined || value === 0) return null;
  const up = value > 0;
  return (
    <Text style={{ color: up ? t.up : t.down, fontSize: 12, fontWeight: "600" }}>
      {up ? "▲" : "▼"} {Math.abs(value).toFixed(1)}%
    </Text>
  );
}
