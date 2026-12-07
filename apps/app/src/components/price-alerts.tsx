// Alertas de precio: caja en la ficha ("avísame si baja de / sube de") y lista en el Portafolio.
import { useCallback, useEffect, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { Link, useRouter } from "expo-router";
import { Chip } from "@/components/chip";
import { api, type Alerts, type PriceAlert } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useCurrency, useMoney } from "@/lib/currency";
import { type Theme, holoFill } from "@/theme";
import { tr, trn } from "@/lib/i18n";
import { cardPath } from "@/lib/slug";
import { setUnseen } from "@/lib/alerts-badge";
import { NotifySettings } from "@/components/notify-settings";

const box = (t: Theme) => ({ backgroundColor: t.card, borderColor: t.border, borderWidth: 1, borderRadius: 12, padding: 14, gap: 8 }) as const;

/** Texto de la condición: "Si baja de $X" / "Si sube de $X". */
function condition(a: PriceAlert, money: (v: number) => string) {
  return `${a.direction === "below" ? tr("Si baja de") : tr("Si sube de")} ${money(a.target)}`;
}

function status(t: Theme, a: PriceAlert, money: (v: number) => string) {
  return a.triggered_at
    ? <Text style={{ color: t.up, fontSize: 13, fontWeight: "600" }}>{tr("✓ Se cumplió: llegó a {v}", { v: money(a.triggered_price ?? 0) })}</Text>
    : <Text style={{ color: t.muted, fontSize: 13 }}>{tr("Esperando · ahora {v}", { v: a.market == null ? tr("sin precio") : money(a.market) })}</Text>;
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
  const [created, setCreated] = useState(false);

  const load = useCallback(() => { api.alerts().then((d) => { setData(d); setUnseen(d.unseen); }).catch(() => setData(null)); }, []);
  useEffect(() => { if (user) load(); setMsg(null); setValue(""); setCreated(false); }, [user, productId, load]);
  if (!user) return null;

  const mine = data?.alerts.filter((a) => a.product_id === productId) ?? [];
  const full = data ? data.alerts.length >= data.limit : false;
  const toUsd = (v: number) => (rate ? v / rate : v);

  const create = async () => {
    const v = Number(value.replace(/[^\d.]/g, ""));
    if (!v) { setMsg(tr("Escribe un precio.")); return; }
    setBusy(true); setMsg(null);
    try {
      await api.createAlert({ product_id: productId, sub_type: subType, direction, target: Math.round(toUsd(v) * 10000) / 10000 });
      setValue(""); setMsg(tr("Listo. Te avisamos cuando se cumpla (campanita, Alertas y notificación si la prendes).")); setCreated(true); load();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (id: number) => { await api.deleteAlert(id).catch(() => null); load(); };

  return (
    <View style={box(t)}>
      <Text style={{ color: t.text, fontWeight: "700" }}>{tr("Alerta de precio")}</Text>
      {mine.map((a) => (
        <View key={a.id} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: t.text, fontSize: 14 }}>{condition(a, money)}{a.sub_type !== "Normal" ? ` · ${a.sub_type}` : ""}</Text>
            {status(t, a, money)}
          </View>
          <Pressable onPress={() => remove(a.id)} accessibilityLabel={tr("Borrar alerta")} style={{ padding: 6 }}>
            <Text style={{ color: t.muted, fontSize: 16 }}>✕</Text>
          </Pressable>
        </View>
      ))}
      {mine.length === 0 && (full ? (
        <Text style={{ color: t.muted, fontSize: 13 }}>
          {data!.limit === 1 ? tr("Ya usas tu alerta gratis. Bórrala desde tu Portafolio para poner una aquí.") : tr("Ya usas tus {limit} alertas. Bórralas desde tu Portafolio para poner una aquí.", { limit: data!.limit })}
          {data!.limit === 1 && <Text> <Link href="/planes" style={{ color: t.accent, textDecorationLine: "underline" }}>{tr("Ver plan Coleccionista")}</Link></Text>}
        </Text>
      ) : (
        <>
          <View style={{ flexDirection: "row", gap: 6 }}>
            <Chip t={t} label={tr("Si baja de")} active={direction === "below"} onPress={() => setDirection("below")} />
            <Chip t={t} label={tr("Si sube de")} active={direction === "above"} onPress={() => setDirection("above")} />
          </View>
          <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
            <TextInput
              value={value}
              onChangeText={setValue}
              onSubmitEditing={create}
              keyboardType="decimal-pad"
              inputMode="decimal"
              placeholder={market ? tr("Ahora {v}", { v: money(market) }) : tr("Precio en {currency}", { currency })}
              placeholderTextColor={t.muted}
              style={{ flex: 1, minWidth: 0, color: t.text, backgroundColor: t.bg, borderWidth: 1, borderColor: t.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 15 }}
              accessibilityLabel={tr("Precio objetivo en {currency}", { currency })}
            />
            <Pressable onPress={create} disabled={busy} style={{ ...holoFill(), borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, opacity: busy ? 0.6 : 1 }}>
              <Text style={{ color: t.accentText, fontWeight: "700" }}>{tr("Crear alerta")}</Text>
            </Pressable>
          </View>
          <Text style={{ color: t.muted, fontSize: 12 }}>{data?.limit && data.limit > 1 ? tr("Tu plan: {n} alertas. Revisamos el precio todos los días.", { n: data.limit }) : tr("Plan gratis: 1 alerta. Revisamos el precio todos los días.")}</Text>
        </>
      ))}
      {msg && <Text style={{ color: t.muted, fontSize: 13 }}>{msg}</Text>}
      {(created || mine.length > 0) && <NotifySettings t={t} compact />}
    </View>
  );
}

/** Lista de alertas (Portafolio y página Alertas). Al verlas, las cumplidas quedan como vistas. */
export function AlertsList({ t, refreshKey, hideEmpty, onPage }: { t: Theme; refreshKey?: number; hideEmpty?: boolean; onPage?: boolean }) {
  const money = useMoney();
  const router = useRouter();
  const [data, setData] = useState<Alerts | null>(null);
  const load = useCallback(() => {
    api.alerts().then((d) => { setData(d); if (d.unseen) api.alertsSeen().then(() => setUnseen(0)).catch(() => null); }).catch(() => setData(null));
  }, []);
  useEffect(load, [load, refreshKey]);
  if (!data || (hideEmpty && !data.alerts.length)) return null;

  return (
    <View style={box(t)}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Text style={{ color: t.text, fontWeight: "700", flex: 1 }}>
          {tr("Tus alertas")} {data.unseen ? <Text style={{ color: t.up }}>· {trn(data.unseen, "{n} nueva", "{n} nuevas")}</Text> : null}
        </Text>
        {!onPage && <Link href="/alertas" style={{ color: t.accent, fontSize: 12, marginRight: 10 }}>{tr("Avisos")}</Link>}
        <Link href="/planes" style={{ color: t.muted, fontSize: 12 }}>{tr("{a} de {b}", { a: data.alerts.length, b: data.limit })}</Link>
      </View>
      {data.alerts.length === 0 && (
        <Text style={{ color: t.muted, fontSize: 13 }}>{tr("Abre la ficha de una carta y crea una alerta para saber cuándo baja o sube de precio.")}</Text>
      )}
      {data.alerts.map((a) => (
        <View key={a.id} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Pressable onPress={() => router.push(cardPath({ id: a.product_id, name: a.name, set_name: a.set_name }))} style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: t.text, fontSize: 14, fontWeight: "600" }} numberOfLines={1}>{a.name}</Text>
            <Text style={{ color: t.muted, fontSize: 12 }} numberOfLines={1}>{a.set_name} · {condition(a, money)}</Text>
            {status(t, a, money)}
          </Pressable>
          <Pressable onPress={() => api.deleteAlert(a.id).then(load).catch(() => null)} accessibilityLabel={tr("Borrar alerta")} style={{ padding: 6 }}>
            <Text style={{ color: t.muted, fontSize: 16 }}>✕</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}
