// Prender/apagar los avisos de alertas en este dispositivo (web: push del navegador; celular: avisos de la app).
import { useEffect, useState } from "react";
import { Platform, Text, View } from "react-native";
import { Button, Notice } from "@/components/form";
import { useCurrency } from "@/lib/currency";
import { disableNotify, enableNotify, notifyState, testNotify, type NotifyState } from "@/lib/notify";
import { isIos } from "@/lib/pwa";
import { tr } from "@/lib/i18n";
import type { Theme } from "@/theme";

function hint(state: NotifyState) {
  if (state === "ios-install") return tr("En iPhone/iPad los avisos solo funcionan con la web en la pantalla de inicio: toca Compartir › Agregar a inicio, ábrela desde ahí y prende los avisos.");
  if (state === "unsupported") return tr("Este navegador no acepta avisos. Prueba con Chrome, Edge, Firefox o Safari actualizado.");
  if (state === "denied") {
    return Platform.OS === "web"
      ? tr("El navegador tiene bloqueados los avisos de este sitio. Toca el candado junto a la dirección › Notificaciones › Permitir, y vuelve a intentar.")
      : tr("Los avisos están bloqueados para la app. Ábrelos en Ajustes del teléfono › Notificaciones › TCG Hits.");
  }
  if (Platform.OS !== "web") return tr("La app revisa tus alertas al abrirla y en segundo plano cada hora más o menos (cuando el teléfono lo permite).");
  if (isIos()) return tr("Te llega un aviso en el iPhone aunque la app esté cerrada.");
  return tr("Te llega un aviso del sistema (en Windows, en la esquina de la pantalla) aunque la pestaña esté cerrada, mientras el navegador esté abierto o en segundo plano.");
}

export function NotifySettings({ t, compact }: { t: Theme; compact?: boolean }) {
  const { currency } = useCurrency();
  const [state, setState] = useState<NotifyState | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => { notifyState().then(setState).catch(() => setState("unsupported")); }, []);
  if (!state) return null;
  // En la caja de la ficha solo se ofrece prenderlos (si se puede y aún no están).
  if (compact && state !== "off") return null;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setMsg(null);
    try { await fn(); } catch (e) { setMsg({ ok: false, text: (e as Error).message || tr("No se pudo. Intenta de nuevo.") }); } finally { setBusy(false); }
  };
  const on = () => run(async () => {
    const s = await enableNotify(currency);
    setState(s);
    if (s === "on") setMsg({ ok: true, text: tr("Listo, este dispositivo recibe avisos de tus alertas.") });
  });
  const off = () => run(async () => { await disableNotify(); setState("off"); setMsg({ ok: true, text: tr("Avisos apagados en este dispositivo.") }); });
  const test = () => run(async () => {
    const ok = await testNotify();
    setMsg(ok ? { ok: true, text: tr("Te mandamos un aviso de prueba. Si no lo ves, revisa que el sistema no tenga en silencio las notificaciones.") } : { ok: false, text: tr("No se pudo mandar el aviso de prueba.") });
  });

  if (compact) {
    return (
      <View style={{ gap: 6 }}>
        <Button t={t} kind="secondary" label={tr("🔔 Avisarme en este dispositivo")} onPress={on} busy={busy} />
        <Notice t={t} msg={msg} />
      </View>
    );
  }

  return (
    <View style={{ gap: 10 }}>
      <Text style={{ color: state === "on" ? t.up : t.muted, fontSize: 14, fontWeight: "600" }}>
        {state === "on" ? tr("✓ Avisos prendidos en este dispositivo") : state === "off" ? tr("Avisos apagados en este dispositivo") : tr("Avisos no disponibles aquí")}
      </Text>
      <Text style={{ color: t.muted, fontSize: 13, lineHeight: 19 }}>{hint(state)}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {state === "off" && <Button t={t} label={tr("Prender avisos")} onPress={on} busy={busy} />}
        {state === "denied" && <Button t={t} kind="secondary" label={tr("Volver a intentar")} onPress={on} busy={busy} />}
        {state === "on" && <Button t={t} kind="secondary" label={tr("Mandar aviso de prueba")} onPress={test} busy={busy} />}
        {state === "on" && <Button t={t} kind="secondary" label={tr("Apagar")} onPress={off} busy={busy} />}
      </View>
      <Notice t={t} msg={msg} />
    </View>
  );
}
