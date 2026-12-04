// Alertas de precio: caja en la ficha ("avísame si baja de / sube de") y lista en el Portafolio.
import { useCallback, useEffect, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { Link, useRouter } from "expo-router";
import { Chip } from "@/components/chip";
import { api, type Alerts, type PriceAlert } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useCurrency, useMoney } from "@/lib/currency";
import { type Theme, holoFill } from "@/theme";

const box = (t: Theme) => ({ backgroundColor: t.card, borderColor: t.border, borderWidth: 1, borderRadius: 12, padding: 14, gap: 8 }) as const;

/** Texto de la condición: "Si baja de $X" / "Si sube de $X". */
function condition(a: PriceAlert, money: (v: number) => string) {
  return `${a.direction === "below" ? "Si baja de" : "Si sube de"} ${money(a.target)}`;
}

function status(t: Theme, a: PriceAlert, money: (v: number) => string) {
  return a.triggered_at
    ? <Text style={{ color: t.up, fontSize: 13, fontWeight: "600" }}>✓ Se cumplió: llegó a {money(a.triggered_price ?? 0)}</Text>
    : <Text style={{ color: t.muted, fontSize: 13 }}>Esperando · ahora {a.market == null ? "sin precio" : money(a.market)}</Text>;
}

export function PriceAlertBox({ t, productId, subType, market }: { t: Theme; productId: number; subType?: string; market?: number | null }) {
  const { user } = useAuth();
  const money = useMoney();
  const { currency, rate } = useCurrency();
  const [data, setData] = useState<Alerts | null>(null);
  const [direction, setDirection] = useState<"below" | "above">("below");
  const [value, setValue] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => { api.alerts().then(setData).catch(() => setData(null)); }, []);
  useEffect(() => { if (user) load(); setMsg(null); setValue(""); }, [user, productId, load]);
  if (!user) return null;

  const mine = data?.alerts.filter((a) => a.product_id === productId) ?? [];
  const full = data ? data.alerts.length >= data.limit : false;
  const toUsd = (v: number) => (currency === "MXN" && rate ? v / rate : v);

  const create = async () => {
    const v = Number(value.replace(/[^\d.]/g, ""));
    if (!v) { setMsg("Escribe un precio."); return; }
    setBusy(true); setMsg(null);
    try {
      await api.createAlert({ product_id: productId, sub_type: subType, direction, target: Math.round(toUsd(v) * 10000) / 10000 });
      setValue(""); setMsg("Listo, te avisamos aquí y en tu Portafolio."); load();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (id: number) => { await api.deleteAlert(id).catch(() => null); load(); };

  return (
    <View style={box(t)}>
      <Text style={{ color: t.text, fontWeight: "700" }}>Alerta de precio</Text>
      {mine.map((a) => (
        <View key={a.id} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: t.text, fontSize: 14 }}>{condition(a, money)}{a.sub_type !== "Normal" ? ` · ${a.sub_type}` : ""}</Text>
            {status(t, a, money)}
          </View>
          <Pressable onPress={() => remove(a.id)} accessibilityLabel="Borrar alerta" style={{ padding: 6 }}>
            <Text style={{ color: t.muted, fontSize: 16 }}>✕</Text>
          </Pressable>
        </View>
      ))}
      {mine.length === 0 && (full ? (
        <Text style={{ color: t.muted, fontSize: 13 }}>
          Ya usas tu{data!.limit === 1 ? " alerta gratis" : `s ${data!.limit} alertas`}. Bórrala desde tu Portafolio para poner una aquí.
          {data!.limit === 1 && <Text> <Link href="/planes" style={{ color: t.accent, textDecorationLine: "underline" }}>Ver plan Coleccionista</Link></Text>}
        </Text>
      ) : (
        <>
          <View style={{ flexDirection: "row", gap: 6 }}>
            <Chip t={t} label="Si baja de" active={direction === "below"} onPress={() => setDirection("below")} />
            <Chip t={t} label="Si sube de" active={direction === "above"} onPress={() => setDirection("above")} />
          </View>
          <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
            <TextInput
              value={value}
              onChangeText={setValue}
              onSubmitEditing={create}
              keyboardType="decimal-pad"
              inputMode="decimal"
              placeholder={market ? `Ahora ${money(market)}` : `Precio en ${currency}`}
              placeholderTextColor={t.muted}
              style={{ flex: 1, minWidth: 0, color: t.text, backgroundColor: t.bg, borderWidth: 1, borderColor: t.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 15 }}
              accessibilityLabel={`Precio objetivo en ${currency}`}
            />
            <Pressable onPress={create} disabled={busy} style={{ ...holoFill(), borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, opacity: busy ? 0.6 : 1 }}>
              <Text style={{ color: t.accentText, fontWeight: "700" }}>Crear alerta</Text>
            </Pressable>
          </View>
          <Text style={{ color: t.muted, fontSize: 12 }}>Plan gratis: 1 alerta. Revisamos el precio cada semana.</Text>
        </>
      ))}
      {msg && <Text style={{ color: t.muted, fontSize: 13 }}>{msg}</Text>}
    </View>
  );
}

/** Lista de alertas para el Portafolio. Al verlas, las cumplidas quedan como vistas. */
export function AlertsList({ t, refreshKey, hideEmpty }: { t: Theme; refreshKey?: number; hideEmpty?: boolean }) {
  const money = useMoney();
  const router = useRouter();
  const [data, setData] = useState<Alerts | null>(null);
  const load = useCallback(() => {
    api.alerts().then((d) => { setData(d); if (d.unseen) api.alertsSeen().catch(() => null); }).catch(() => setData(null));
  }, []);
  useEffect(load, [load, refreshKey]);
  if (!data || (hideEmpty && !data.alerts.length)) return null;

  return (
    <View style={box(t)}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Text style={{ color: t.text, fontWeight: "700", flex: 1 }}>
          Tus alertas {data.unseen ? <Text style={{ color: t.up }}>· {data.unseen} nueva{data.unseen > 1 ? "s" : ""}</Text> : null}
        </Text>
        <Link href="/planes" style={{ color: t.muted, fontSize: 12 }}>{data.alerts.length} de {data.limit}</Link>
      </View>
      {data.alerts.length === 0 && (
        <Text style={{ color: t.muted, fontSize: 13 }}>Abre la ficha de una carta y crea una alerta para saber cuándo baja o sube de precio.</Text>
      )}
      {data.alerts.map((a) => (
        <View key={a.id} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Pressable onPress={() => router.push(`/card/${a.product_id}`)} style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: t.text, fontSize: 14, fontWeight: "600" }} numberOfLines={1}>{a.name}</Text>
            <Text style={{ color: t.muted, fontSize: 12 }} numberOfLines={1}>{a.set_name} · {condition(a, money)}</Text>
            {status(t, a, money)}
          </Pressable>
          <Pressable onPress={() => api.deleteAlert(a.id).then(load).catch(() => null)} accessibilityLabel="Borrar alerta" style={{ padding: 6 }}>
            <Text style={{ color: t.muted, fontSize: 16 }}>✕</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}
