// Caja de la ficha para guardar la carta en el portafolio: variante, cantidad y botón.
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Chip } from "@/components/chip";
import { api, type Price } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { refreshPortfolios, usePortfolios } from "@/lib/portfolios";
import { type Theme, holoFill } from "@/theme";

export function AddToPortfolio({ t, productId, prices, defaultSubType }: {
  t: Theme; productId: number; prices: Price[]; defaultSubType?: string;
}) {
  const { user } = useAuth();
  const router = useRouter();
  const variants = [...new Set(prices.map((p) => p.sub_type))];
  const [sub, setSub] = useState(defaultSubType ?? variants[0]);
  const [qty, setQty] = useState(1);
  // Certificada PSA: se guarda como variante "PSA 10" y su precio sale de las ventas de eBay de ese grado.
  const [psa, setPsa] = useState<number | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { list, target, setTarget } = usePortfolios();
  useEffect(() => { setSub(defaultSubType ?? variants[0]); setMsg(null); setQty(1); setPsa(null); }, [productId]); // eslint-disable-line react-hooks/exhaustive-deps

  const box = { backgroundColor: t.card, borderColor: t.border, borderWidth: 1, borderRadius: 12, padding: 14, gap: 8 } as const;
  const button = { ...holoFill(), borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, alignItems: "center" } as const;

  if (!user) {
    return (
      <View style={box}>
        <Text style={{ color: t.text, fontWeight: "700" }}>Portafolio</Text>
        <Text style={{ color: t.muted, fontSize: 13 }}>Crea tu cuenta gratis para guardar esta carta y seguir su valor.</Text>
        <Pressable onPress={() => router.push("/portafolio")} style={button}>
          <Text style={{ color: t.accentText, fontWeight: "700" }}>Crear cuenta o entrar</Text>
        </Pressable>
      </View>
    );
  }

  const add = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await api.addToPortfolio([{ product_id: productId, sub_type: psa ? `PSA ${psa}` : sub, quantity: qty }], target?.id);
      refreshPortfolios();
      setMsg(`Agregada${qty > 1 ? `s ${qty}` : ""} a ${target && (list?.length ?? 0) > 1 ? target.name : "tu portafolio"}.`);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const step = { width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: t.border, alignItems: "center", justifyContent: "center" } as const;
  return (
    <View style={box}>
      <Text style={{ color: t.text, fontWeight: "700" }}>Agregar al portafolio</Text>
      {list && list.length > 1 && (
        <View style={{ gap: 4 }}>
          <Text style={{ color: t.muted, fontSize: 12 }}>¿En cuál portafolio?</Text>
          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
            {list.map((p) => <Chip key={p.id} t={t} label={p.name} active={target?.id === p.id} onPress={() => setTarget(p.id)} />)}
          </View>
        </View>
      )}
      <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
        {variants.length > 1
          ? variants.map((v) => <Chip key={v} t={t} label={v} active={!psa && sub === v} onPress={() => { setSub(v); setPsa(null); }} />)
          : <Chip t={t} label="Sin gradear" active={!psa} onPress={() => setPsa(null)} />}
        <Chip t={t} label="Gradeada PSA" active={!!psa} onPress={() => setPsa((g) => g ?? 10)} />
      </View>
      {psa && (
        <View style={{ gap: 4 }}>
          <Text style={{ color: t.muted, fontSize: 12 }}>Grado PSA (precio de sus ventas en eBay)</Text>
          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
            {[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((g) => <Chip key={g} t={t} label={String(g)} active={psa === g} onPress={() => setPsa(g)} />)}
          </View>
        </View>
      )}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Pressable style={step} onPress={() => setQty((q) => Math.max(1, q - 1))} accessibilityLabel="Menos">
          <Text style={{ color: t.text, fontSize: 16, fontWeight: "700" }}>−</Text>
        </Pressable>
        <Text style={{ color: t.text, fontWeight: "700", minWidth: 24, textAlign: "center" }}>{qty}</Text>
        <Pressable style={step} onPress={() => setQty((q) => Math.min(9999, q + 1))} accessibilityLabel="Más">
          <Text style={{ color: t.text, fontSize: 16, fontWeight: "700" }}>+</Text>
        </Pressable>
        <Pressable onPress={add} disabled={busy} style={[button, { flex: 1 }, busy && { opacity: 0.6 }]}>
          <Text style={{ color: t.accentText, fontWeight: "700" }}>{busy ? "Agregando…" : "Agregar"}</Text>
        </Pressable>
      </View>
      {msg && (
        <Pressable onPress={() => router.push("/portafolio")}>
          <Text style={{ color: t.accent, fontSize: 13 }}>{msg} Ver portafolio ›</Text>
        </Pressable>
      )}
    </View>
  );
}
