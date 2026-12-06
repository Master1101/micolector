// Agregar en lote: pegas tu lista (una carta por línea, con cantidad opcional) y eliges el producto de cada línea.
import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { Stack, useRouter } from "expo-router";
import { api, type SearchResult } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { refreshPortfolios, usePortfolios } from "@/lib/portfolios";
import { TargetButton } from "@/components/portfolio-picker";
import { useMoney } from "@/lib/currency";
import { useTheme, holoFill } from "@/theme";
import { usePageTitle } from "@/lib/page-title";
import { tr, trn } from "@/lib/i18n";

type Line = { query: string; quantity: number; candidates: SearchResult[]; pick: number; on: boolean };

const EXAMPLE = tr("3x Charizard 4/102\nPikachu x2\nBooster Box Team Up");

export default function BatchScreen() {
  usePageTitle(tr("Agregar en lote"));
  const t = useTheme();
  const money = useMoney();
  const router = useRouter();
  const { user } = useAuth();
  const [text, setText] = useState("");
  const [lines, setLines] = useState<Line[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { target, setView } = usePortfolios();

  const chosen = useMemo(() => (lines ?? []).filter((l) => l.on && l.candidates[l.pick]), [lines]);
  const box = { backgroundColor: t.card, borderColor: t.border, borderWidth: 1, borderRadius: 12, padding: 14, gap: 8 } as const;
  const primary = { ...holoFill(), borderRadius: 10, paddingHorizontal: 16, paddingVertical: 12, alignItems: "center" } as const;

  if (!user) {
    return (
      <View style={{ padding: 16, maxWidth: 760, width: "100%", alignSelf: "center" }}>
        <Stack.Screen options={{ title: tr("Agregar en lote") }} />
        <View style={box}>
          <Text style={{ color: t.text, fontWeight: "700" }}>{tr("Crea tu cuenta para agregar cartas en lote")}</Text>
          <Pressable onPress={() => router.push("/portafolio?modo=registro")} style={primary}>
            <Text style={{ color: t.accentText, fontWeight: "700" }}>{tr("Crear cuenta o entrar")}</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const search = async () => {
    setBusy(true); setError(null);
    try {
      const r = await api.matchLines(text.split("\n"));
      setLines(r.lines.map((l) => ({ ...l, pick: 0, on: l.candidates.length > 0 })));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const update = (i: number, patch: Partial<Line>) => setLines((ls) => ls!.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const addAll = async () => {
    setBusy(true); setError(null);
    try {
      const r = await api.addToPortfolio(chosen.map((l) => ({ product_id: l.candidates[l.pick].id, quantity: l.quantity })), target?.id);
      // Al terminar se abre el portafolio donde quedaron.
      setView(r.portfolio_id);
      refreshPortfolios();
      router.replace("/portafolio");
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 12, maxWidth: 760, width: "100%", alignSelf: "center" }}>
      <Stack.Screen options={{ title: tr("Agregar en lote") }} />
      <Text style={{ color: t.text, fontFamily: t.display, fontSize: 24, fontWeight: "700" }}>{tr("Agregar en lote")}</Text>
      <Text style={{ color: t.muted, fontSize: 14 }}>
        {tr("Pega tu lista, una carta o producto por línea. Puedes poner la cantidad al inicio o al final (3x Charizard, Pikachu x2). Máximo 50 líneas.")}
      </Text>
      <TextInput
        value={text}
        onChangeText={setText}
        multiline
        placeholder={EXAMPLE}
        placeholderTextColor={t.muted}
        style={{ minHeight: 140, color: t.text, backgroundColor: t.card, borderWidth: 1, borderColor: t.border, borderRadius: 12, padding: 12, fontSize: 15, textAlignVertical: "top" }}
        accessibilityLabel={tr("Lista de cartas")}
      />
      <Pressable onPress={search} disabled={busy || !text.trim()} style={[primary, (busy || !text.trim()) && { opacity: 0.6 }]}>
        <Text style={{ color: t.accentText, fontWeight: "700" }}>{lines ? tr("Buscar de nuevo") : tr("Buscar cartas")}</Text>
      </Pressable>
      {error && <Text style={{ color: t.down }}>{error}</Text>}
      {busy && !lines && <ActivityIndicator color={t.accent} />}

      {lines?.map((l, i) => (
        <View key={i} style={[box, !l.on && { opacity: 0.55 }]}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Pressable
              onPress={() => update(i, { on: !l.on })}
              disabled={!l.candidates.length}
              accessibilityRole="checkbox"
              aria-checked={l.on}
              style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: l.on ? t.accent : t.border, backgroundColor: l.on ? t.accent : "transparent", alignItems: "center", justifyContent: "center" }}
            >
              {l.on && <Text style={{ color: t.accentText, fontSize: 13, fontWeight: "800" }}>✓</Text>}
            </Pressable>
            <Text style={{ color: t.text, fontWeight: "700", flex: 1 }} numberOfLines={1}>{l.query}</Text>
            <Pressable onPress={() => update(i, { quantity: Math.max(1, l.quantity - 1) })} style={{ paddingHorizontal: 8 }} accessibilityLabel={tr("Menos")}>
              <Text style={{ color: t.text, fontSize: 18 }}>−</Text>
            </Pressable>
            <Text style={{ color: t.text, fontWeight: "700", minWidth: 22, textAlign: "center" }}>{l.quantity}</Text>
            <Pressable onPress={() => update(i, { quantity: Math.min(9999, l.quantity + 1) })} style={{ paddingHorizontal: 8 }} accessibilityLabel={tr("Más")}>
              <Text style={{ color: t.text, fontSize: 18 }}>+</Text>
            </Pressable>
          </View>
          {l.candidates.length === 0 ? (
            <Text style={{ color: t.muted, fontSize: 13 }}>{tr("No encontramos esta. Prueba con el nombre y el número de la carta.")}</Text>
          ) : (
            l.candidates.map((c, j) => (
              <Pressable
                key={c.id}
                onPress={() => update(i, { pick: j, on: true })}
                style={{ flexDirection: "row", alignItems: "center", gap: 8, padding: 8, borderRadius: 8, borderWidth: 1, borderColor: l.pick === j ? t.accent : t.border, backgroundColor: l.pick === j ? t.bg : "transparent" }}
              >
                <View style={{ flex: 1 }}>
                  <Text style={{ color: t.text, fontSize: 14 }} numberOfLines={1}>{c.name}</Text>
                  <Text style={{ color: t.muted, fontSize: 12 }} numberOfLines={1}>
                    {c.set_name}{c.number ? ` · ${c.number}` : ""} · {c.game_name}
                  </Text>
                </View>
                <Text style={{ color: t.text, fontWeight: "600", fontSize: 13 }}>{c.market == null ? tr("Sin precio") : `${c.listed ? "⚠ " : ""}${money(c.market)}`}</Text>
              </Pressable>
            ))
          )}
        </View>
      ))}

      {lines && <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}><TargetButton t={t} /></View>}
      {lines && (
        <Pressable onPress={addAll} disabled={busy || !chosen.length} style={[primary, (busy || !chosen.length) && { opacity: 0.6 }]}>
          <Text style={{ color: t.accentText, fontWeight: "700" }}>
            {busy ? tr("Agregando…") : trn(chosen.length, "Agregar {n} línea al portafolio", "Agregar {n} líneas al portafolio")}
          </Text>
        </Pressable>
      )}
    </ScrollView>
  );
}
