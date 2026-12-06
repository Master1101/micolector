// Botón "ES · MXN ▾" del menú: abre una ventana para elegir idioma (español / inglés) y moneda de los precios.
// Los precios vienen en dólares y se convierten con el tipo de cambio de la semana.
import { useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { currencyName, useCurrency } from "@/lib/currency";
import { LANGS, tr, useLang } from "@/lib/i18n";
import { sheetStyle, type Theme } from "@/theme";

export function CurrencyToggle({ t }: { t: Theme }) {
  const { currency } = useCurrency();
  const { lang } = useLang();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={tr("Idioma y moneda: {lang}, {cur}. Cambiar", { lang: lang === "en" ? "English" : "Español", cur: currency })}
        style={{ flexDirection: "row", alignItems: "center", gap: 4, borderWidth: 1, borderColor: t.border, borderRadius: 999, marginRight: 12, paddingHorizontal: 10, paddingVertical: 5 }}
      >
        <Text style={{ color: t.text, fontSize: 12, fontWeight: "600" }}>{lang.toUpperCase()} · {currency}</Text>
        <Text style={{ color: t.muted, fontSize: 10 }}>▾</Text>
      </Pressable>
      {open && <RegionDialog t={t} onClose={() => setOpen(false)} />}
    </>
  );
}

function RegionDialog({ t, onClose }: { t: Theme; onClose: () => void }) {
  const { currency, currencies, setCurrency } = useCurrency();
  const { lang, setLang } = useLang();
  const [q, setQ] = useState("");
  const rows = useMemo(() => {
    const all = currencies.map((c) => ({ code: c, name: currencyName(c) }));
    const term = q.trim().toLowerCase();
    return term ? all.filter((r) => r.code.toLowerCase().includes(term) || r.name.toLowerCase().includes(term)) : all;
  }, [currencies, q]);

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center", padding: 16 }}>
        {/* Tocar dentro de la tarjeta no la cierra */}
        <Pressable
          onPress={() => {}}
          accessibilityRole="none"
          aria-modal
          accessibilityLabel={tr("Idioma y moneda")}
          style={{ width: "100%", maxWidth: 420, maxHeight: "90%", ...sheetStyle(t), borderRadius: 16, borderWidth: 1, borderColor: t.border, padding: 18, gap: 12 }}
        >
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Text style={{ flex: 1, color: t.text, fontFamily: t.display, fontSize: 20, fontWeight: "700" }}>{tr("Idioma y moneda")}</Text>
            <Pressable onPress={onClose} accessibilityLabel={tr("Cerrar")} hitSlop={10}>
              <Text style={{ color: t.muted, fontSize: 18 }}>✕</Text>
            </Pressable>
          </View>

          <Text style={{ color: t.muted, fontSize: 12, fontWeight: "700", letterSpacing: 0.6 }}>{tr("IDIOMA")}</Text>
          <View accessibilityRole="radiogroup" style={{ flexDirection: "row", gap: 8 }}>
            {LANGS.map((l) => {
              const on = l.code === lang;
              return (
                <Pressable
                  key={l.code}
                  onPress={() => setLang(l.code)}
                  accessibilityRole="radio"
                  aria-checked={on}
                  style={{ flex: 1, alignItems: "center", paddingVertical: 9, borderRadius: 10, borderWidth: 1, borderColor: on ? t.accent : t.border, backgroundColor: on ? t.accentSoft : t.bg }}
                >
                  <Text style={{ color: on ? t.text : t.muted, fontWeight: on ? "700" : "500", fontSize: 14 }}>{l.label}</Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={{ color: t.muted, fontSize: 12, fontWeight: "700", letterSpacing: 0.6, marginTop: 4 }}>{tr("MONEDA DE LOS PRECIOS")}</Text>
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder={tr("Buscar moneda…")}
            placeholderTextColor={t.muted}
            accessibilityLabel={tr("Buscar moneda")}
            style={{ color: t.text, backgroundColor: t.bg, borderWidth: 1, borderColor: t.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 15 }}
          />
          <ScrollView accessibilityRole="radiogroup" style={{ maxHeight: 320, flexGrow: 0 }} contentContainerStyle={{ gap: 2 }}>
            {rows.map((r) => {
              const on = r.code === currency;
              return (
                <Pressable
                  key={r.code}
                  onPress={() => { setCurrency(r.code); onClose(); }}
                  accessibilityRole="radio"
                  aria-checked={on}
                  style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 10, paddingVertical: 9, borderRadius: 8, backgroundColor: on ? t.accentSoft : "transparent" }}
                >
                  <Text style={{ color: t.text, fontWeight: "700", fontSize: 14, width: 44 }}>{r.code}</Text>
                  <Text style={{ color: on ? t.text : t.muted, fontSize: 14, flex: 1 }} numberOfLines={1}>{r.name}</Text>
                  {on && <Text style={{ color: t.accent, fontWeight: "700" }}>✓</Text>}
                </Pressable>
              );
            })}
            {rows.length === 0 && <Text style={{ color: t.muted, fontSize: 14, padding: 10 }}>{tr("No encontramos esa moneda.")}</Text>}
          </ScrollView>
          <Text style={{ color: t.muted, fontSize: 12, lineHeight: 17 }}>
            {tr("Los precios vienen en dólares (TCGplayer y eBay) y se convierten con el tipo de cambio de la semana. No incluyen envío ni impuestos de importación.")}
          </Text>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
