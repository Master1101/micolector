import { Pressable, Text, View } from "react-native";
import { useCurrency, type Currency } from "@/lib/currency";
import type { Theme } from "@/theme";

/** Selector MXN / USD. Los precios vienen en dólares y se convierten con el tipo de cambio de la semana. */
export function CurrencyToggle({ t }: { t: Theme }) {
  const { currency, setCurrency, rate } = useCurrency();
  const options: Currency[] = ["MXN", "USD"];
  return (
    <View
      accessibilityRole="radiogroup"
      style={{ flexDirection: "row", borderWidth: 1, borderColor: t.border, borderRadius: 999, marginRight: 12, overflow: "hidden" }}
    >
      {options.map((c) => {
        const active = currency === c;
        const disabled = c === "MXN" && !rate;
        return (
          <Pressable
            key={c}
            disabled={disabled}
            accessibilityRole="radio"
            aria-checked={active}
            aria-disabled={disabled}
            onPress={() => setCurrency(c)}
            style={{ paddingHorizontal: 10, paddingVertical: 4, backgroundColor: active ? t.accent : "transparent" }}
          >
            <Text style={{ color: active ? t.accentText : disabled ? t.border : t.text, fontSize: 12, fontWeight: "600" }}>{c}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
