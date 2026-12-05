// Caja de la ficha para guardar la carta en el portafolio: variante, cantidad y botón.
// Si ya la tienes, arriba dice cuántas, en qué portafolio y variante, y deja cambiarlas.
import { useCallback, useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Chip } from "@/components/chip";
import { api, type CardHolding, type Price } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { refreshPortfolios, usePortfolios } from "@/lib/portfolios";
import { type Theme, holoFill } from "@/theme";
import { tr, trn } from "@/lib/i18n";

export function AddToPortfolio({ t, productId, prices, defaultSubType }: {
  t: Theme; productId: number; prices: Price[]; defaultSubType?: string;
}) {
  const { user } = useAuth();
  const router = useRouter();
  const variants = [...new Set(prices.map((p) => p.sub_type))];
  const [sub, setSub] = useState(defaultSubType ?? variants[0]);
  const [qty, setQty] = useState(1);
  // Certificada PSA: se guarda como variante "PSA 10" y su precio sale de las ventas de ese grado.
  const [psa, setPsa] = useState<number | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { list, target, setTarget } = usePortfolios();
  const [held, setHeld] = useState<CardHolding[] | null>(null);
  useEffect(() => { setSub(defaultSubType ?? variants[0]); setMsg(null); setQty(1); setPsa(null); }, [productId]); // eslint-disable-line react-hooks/exhaustive-deps
  const loadHeld = useCallback(() => {
    if (!user) return setHeld(null);
    api.cardHoldings(productId).then(setHeld).catch(() => setHeld(null));
  }, [user, productId]);
  useEffect(() => { setHeld(null); loadHeld(); }, [loadHeld]);

  const box = { backgroundColor: t.card, borderColor: t.border, borderWidth: 1, borderRadius: 12, padding: 14, gap: 8 } as const;
  const button = { ...holoFill(), borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, alignItems: "center" } as const;

  if (!user) {
    return (
      <View style={box}>
        <Text style={{ color: t.text, fontWeight: "700" }}>{tr("Portafolio")}</Text>
        <Text style={{ color: t.muted, fontSize: 13 }}>{tr("Crea tu cuenta gratis para guardar esta carta y seguir su valor.")}</Text>
        <Pressable onPress={() => router.push("/portafolio")} style={button}>
          <Text style={{ color: t.accentText, fontWeight: "700" }}>{tr("Crear cuenta o entrar")}</Text>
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
      loadHeld();
      setMsg(trn(qty, "Agregada a {dest}.", "Agregadas {n} a {dest}.", { dest: target && (list?.length ?? 0) > 1 ? target.name : tr("tu portafolio") }));
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const step = { width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: t.border, alignItems: "center", justifyContent: "center" } as const;
  return (
    <View style={box}>
      {held && held.length > 0 && (
        <View style={{ gap: 6, paddingBottom: 10, borderBottomWidth: 1, borderColor: t.border }}>
          <Text style={{ color: t.text, fontWeight: "700" }}>{tr("✓ Ya la tienes")}</Text>
          {held.map((h) => (
            <HeldRow key={h.id} t={t} item={h} showPortfolio={(list?.length ?? 0) > 1}
              portfolios={list ?? []} onChange={() => { loadHeld(); refreshPortfolios(); }} />
          ))}
        </View>
      )}
      <Text style={{ color: t.text, fontWeight: "700" }}>{held && held.length > 0 ? tr("Agregar más") : tr("Agregar al portafolio")}</Text>
      {list && list.length > 1 && (
        <View style={{ gap: 4 }}>
          <Text style={{ color: t.muted, fontSize: 12 }}>{tr("¿En cuál portafolio?")}</Text>
          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
            {list.map((p) => <Chip key={p.id} t={t} label={p.name} active={target?.id === p.id} onPress={() => setTarget(p.id)} />)}
          </View>
        </View>
      )}
      <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
        {variants.length > 1
          ? variants.map((v) => <Chip key={v} t={t} label={v} active={!psa && sub === v} onPress={() => { setSub(v); setPsa(null); }} />)
          : <Chip t={t} label={tr("Sin gradear")} active={!psa} onPress={() => setPsa(null)} />}
        <Chip t={t} label={tr("Gradeada PSA")} active={!!psa} onPress={() => setPsa((g) => g ?? 10)} />
      </View>
      {psa && (
        <View style={{ gap: 4 }}>
          <Text style={{ color: t.muted, fontSize: 12 }}>{tr("Grado PSA")}</Text>
          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
            {[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((g) => <Chip key={g} t={t} label={String(g)} active={psa === g} onPress={() => setPsa(g)} />)}
          </View>
        </View>
      )}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Pressable style={step} onPress={() => setQty((q) => Math.max(1, q - 1))} accessibilityLabel={tr("Menos")}>
          <Text style={{ color: t.text, fontSize: 16, fontWeight: "700" }}>−</Text>
        </Pressable>
        <Text style={{ color: t.text, fontWeight: "700", minWidth: 24, textAlign: "center" }}>{qty}</Text>
        <Pressable style={step} onPress={() => setQty((q) => Math.min(9999, q + 1))} accessibilityLabel={tr("Más")}>
          <Text style={{ color: t.text, fontSize: 16, fontWeight: "700" }}>+</Text>
        </Pressable>
        <Pressable onPress={add} disabled={busy} style={[button, { flex: 1 }, busy && { opacity: 0.6 }]}>
          <Text style={{ color: t.accentText, fontWeight: "700" }}>{busy ? tr("Agregando…") : tr("Agregar")}</Text>
        </Pressable>
      </View>
      {msg && (
        <Pressable onPress={() => router.push("/portafolio")}>
          <Text style={{ color: t.accent, fontSize: 13 }}>{tr("{msg} Ver portafolio ›", { msg })}</Text>
        </Pressable>
      )}
    </View>
  );
}

/** Una entrada que ya tienes: cantidad, variante y portafolio; Editar abre cantidad, mover y quitar. */
function HeldRow({ t, item, showPortfolio, portfolios, onChange }: {
  t: Theme; item: CardHolding; showPortfolio: boolean; portfolios: { id: number; name: string }[]; onChange: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [qty, setQty] = useState(item.quantity);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => setQty(item.quantity), [item.quantity]);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setErr(null);
    try {
      await fn();
      setOpen(false);
      onChange();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const step = { width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderColor: t.border, alignItems: "center", justifyContent: "center" } as const;
  const small = { borderWidth: 1, borderColor: t.border, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 } as const;
  const others = portfolios.filter((p) => p.id !== item.portfolio_id);
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Text style={{ color: t.text, fontSize: 14, flex: 1 }}>
          <Text style={{ fontWeight: "700" }}>{item.quantity} ×</Text> {item.sub_type}
          {showPortfolio ? <Text style={{ color: t.muted }}> · {item.portfolio_name}</Text> : null}
        </Text>
        <Pressable onPress={() => setOpen((o) => !o)} style={small} aria-expanded={open}
          accessibilityLabel={`${open ? tr("Cerrar") : tr("Editar")} ${item.sub_type}${showPortfolio ? " " + tr("en {name}", { name: item.portfolio_name }) : ""}`}>
          <Text style={{ color: t.accent, fontWeight: "600", fontSize: 13 }}>{open ? tr("Cerrar") : tr("Editar")}</Text>
        </Pressable>
      </View>
      {open && (
        <View style={{ gap: 8, paddingLeft: 4 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <Pressable style={step} onPress={() => setQty((q) => Math.max(1, q - 1))} accessibilityLabel={tr("Quitar una")}>
              <Text style={{ color: t.text, fontWeight: "700" }}>−</Text>
            </Pressable>
            <Text style={{ color: t.text, fontWeight: "700", minWidth: 24, textAlign: "center" }}>{qty}</Text>
            <Pressable style={step} onPress={() => setQty((q) => Math.min(9999, q + 1))} accessibilityLabel={tr("Sumar una")}>
              <Text style={{ color: t.text, fontWeight: "700" }}>+</Text>
            </Pressable>
            <Pressable disabled={busy || qty === item.quantity} onPress={() => run(() => api.setQuantity(item.id, qty))}
              style={[{ ...holoFill(), borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 }, (busy || qty === item.quantity) && { opacity: 0.5 }]}>
              <Text style={{ color: t.accentText, fontWeight: "700", fontSize: 13 }}>{tr("Guardar")}</Text>
            </Pressable>
            <Pressable disabled={busy} onPress={() => run(() => api.removeFromPortfolio(item.id))} style={small}>
              <Text style={{ color: t.down, fontWeight: "600", fontSize: 13 }}>{tr("Quitar del portafolio")}</Text>
            </Pressable>
          </View>
          {others.length > 0 && (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <Text style={{ color: t.muted, fontSize: 12 }}>{tr("Mover a:")}</Text>
              {others.map((p) => (
                <Pressable key={p.id} disabled={busy} onPress={() => run(() => api.moveItems([item.id], p.id))} style={small}>
                  <Text style={{ color: t.text, fontSize: 13 }}>{p.name}</Text>
                </Pressable>
              ))}
            </View>
          )}
          {err && <Text style={{ color: t.down, fontSize: 12 }}>{err}</Text>}
        </View>
      )}
    </View>
  );
}
