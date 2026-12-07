// Campanita de alertas (menú de arriba y encabezado del celular): número de alertas cumplidas que no has visto.
// También corre lo que mantiene los avisos al día (NotifyRunner, en el _layout de la raíz).
import { useEffect, useRef } from "react";
import { AppState, Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { BellIcon } from "@/components/icons";
import { refreshUnseen, setUnseen, useUnseen } from "@/lib/alerts-badge";
import { useAuth } from "@/lib/auth";
import { useCurrency } from "@/lib/currency";
import { disableNotify, startNotify, syncNotify } from "@/lib/notify";
import { tr, trn } from "@/lib/i18n";
import { type Theme, holoFill } from "@/theme";

export function AlertsBell({ t, compact }: { t: Theme; compact?: boolean }) {
  const { user } = useAuth();
  const router = useRouter();
  const n = useUnseen();
  if (!user) return null;
  return (
    <Pressable
      onPress={() => router.push("/alertas")}
      accessibilityRole="link"
      accessibilityLabel={n ? trn(n, "Alertas: {n} nueva", "Alertas: {n} nuevas") : tr("Alertas")}
      style={{ padding: 6, marginRight: compact ? 4 : 0 }}
    >
      <BellIcon color={n ? t.text : t.muted} size={compact ? 20 : 21} />
      {n > 0 && (
        <View style={{ position: "absolute", top: 1, right: 0, minWidth: 17, height: 17, borderRadius: 9, paddingHorizontal: 4, alignItems: "center", justifyContent: "center", ...holoFill() }}>
          <Text style={{ color: t.accentText, fontSize: 11, fontWeight: "800" }}>{n > 9 ? "9+" : n}</Text>
        </View>
      )}
    </Pressable>
  );
}

/** Sin pantalla: con sesión revisa las alertas al abrir/volver a la app y cada 15 min; al salir apaga los avisos del dispositivo. */
export function NotifyRunner() {
  const { user, ready } = useAuth();
  const { currency } = useCurrency();
  const router = useRouter();
  const had = useRef(false);

  useEffect(() => startNotify((url) => router.push(url as never)), [router]);

  useEffect(() => {
    if (!ready) return;
    if (!user) {
      setUnseen(0);
      if (had.current) disableNotify().catch(() => {});
      had.current = false;
      return;
    }
    had.current = true;
    const check = () => { refreshUnseen().catch(() => {}); };
    check();
    const timer = setInterval(check, 15 * 60_000);
    // En la web AppState sigue la visibilidad de la pestaña.
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") check(); });
    return () => { clearInterval(timer); sub.remove(); };
  }, [user, ready]);

  // Idioma y moneda del dispositivo al día en la suscripción (y la cuenta correcta si cambió).
  useEffect(() => { if (user) syncNotify(currency).catch(() => {}); }, [user, currency]);
  return null;
}
