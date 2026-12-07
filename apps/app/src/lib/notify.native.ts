// Avisos de alertas en la app del celular (APK de Android y app de iPhone).
// Las apps de prueba no tienen cuenta de Firebase ni de Apple de paga, así que no reciben push del servidor:
// la misma app revisa tus alertas (al abrirla y en segundo plano cada hora más o menos, cuando el sistema la deja)
// y muestra un aviso del sistema con cada alerta nueva que se cumplió. Cuando haya cuentas de Firebase/Apple
// se puede cambiar a push del servidor sin tocar las pantallas.
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import * as TaskManager from "expo-task-manager";
import * as BackgroundTask from "expo-background-task";
import * as SecureStore from "expo-secure-store";
import { api, setSessionToken, type PriceAlert } from "@/lib/api";
import { SESSION_KEY } from "@/lib/auth";
import { formatMoney } from "@/lib/currency";
import { tr } from "@/lib/i18n";
import { cardPath } from "@/lib/slug";

export type NotifyState = "on" | "off" | "denied" | "unsupported" | "ios-install";

const TASK = "alertas-de-precio";
const ON = "micolector.notify";
const SHOWN = "micolector.notify.shown";
const CURRENCY = "micolector.notify.currency";
const CHANNEL = "alertas";

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

// Tarea en segundo plano: Android (WorkManager) cada ~1 h como mínimo; iPhone cuando iOS decide.
TaskManager.defineTask(TASK, async () => {
  try {
    await checkNewAlerts();
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

const read = (k: string) => SecureStore.getItemAsync(k).catch(() => null);
const write = (k: string, v: string | null) => (v === null ? SecureStore.deleteItemAsync(k) : SecureStore.setItemAsync(k, v)).catch(() => {});

async function channel() {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(CHANNEL, {
    name: tr("Alertas de precio"),
    importance: Notifications.AndroidImportance.HIGH,
    lightColor: "#7c5cff",
  });
}

export async function notifyState(): Promise<NotifyState> {
  const perm = await Notifications.getPermissionsAsync().catch(() => null);
  if (!perm) return "unsupported";
  if (!perm.granted && !perm.canAskAgain) return "denied";
  return perm.granted && (await read(ON)) === "1" ? "on" : "off";
}

/** Ids de alertas que ya se avisaron en este celular (para no repetir). */
async function shownIds(): Promise<number[]> {
  try { return JSON.parse((await read(SHOWN)) ?? "[]") as number[]; } catch { return []; }
}

const fresh = (alerts: PriceAlert[]) => alerts.filter((a) => a.triggered_at && !a.seen);

export async function enableNotify(currency: string): Promise<NotifyState> {
  await channel();
  const perm = await Notifications.requestPermissionsAsync();
  if (!perm.granted) return perm.canAskAgain ? "off" : "denied";
  await write(ON, "1");
  await write(CURRENCY, currency);
  // Las alertas que ya se cumplieron antes de prender los avisos no se avisan de golpe.
  const data = await api.alerts().catch(() => null);
  if (data) await write(SHOWN, JSON.stringify(fresh(data.alerts).map((a) => a.id)));
  await BackgroundTask.registerTaskAsync(TASK, { minimumInterval: 60 }).catch(() => {});
  return "on";
}

export async function disableNotify() {
  await write(ON, null);
  await BackgroundTask.unregisterTaskAsync(TASK).catch(() => {});
}

export async function syncNotify(currency: string) {
  if ((await read(ON)) === "1") await write(CURRENCY, currency);
}

/** Revisa tus alertas y muestra un aviso por cada una que se cumplió y aún no se avisó en este celular. */
export async function checkNewAlerts() {
  if ((await read(ON)) !== "1") return;
  // En segundo plano la app puede correr sin pantallas: la sesión se lee del almacenamiento seguro.
  const token = await read(SESSION_KEY);
  if (!token) return;
  setSessionToken(token);
  const data = await api.alerts();
  const shown = await shownIds();
  const todo = fresh(data.alerts).filter((a) => !shown.includes(a.id));
  if (!todo.length) return;
  const cur = (await read(CURRENCY)) ?? "MXN";
  const rates = cur === "USD" ? null : await api.fx().catch(() => null);
  const rate = cur === "USD" ? 1 : rates?.[cur];
  const money = (usd: number) => (rate ? formatMoney(usd * rate, cur) : formatMoney(usd, "USD"));
  await channel();
  for (const a of todo) {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: a.direction === "below"
          ? tr("{name} bajó a {v}", { name: a.name, v: money(a.triggered_price ?? 0) })
          : tr("{name} subió a {v}", { name: a.name, v: money(a.triggered_price ?? 0) }),
        body: `${a.set_name} · ${a.direction === "below" ? tr("Tu alerta: menos de {v}", { v: money(a.target) }) : tr("Tu alerta: más de {v}", { v: money(a.target) })}`,
        data: { url: cardPath({ id: a.product_id, name: a.name, set_name: a.set_name }) },
      },
      trigger: Platform.OS === "android" ? { channelId: CHANNEL } : null,
    });
  }
  await write(SHOWN, JSON.stringify([...shown, ...todo.map((a) => a.id)].slice(-300)));
}

/** Escucha los toques en los avisos (abre la carta) y revisa alertas al abrir la app. */
export function startNotify(open: (url: string) => void): () => void {
  const go = (r: Notifications.NotificationResponse | null) => {
    const url = r?.notification.request.content.data?.url;
    if (typeof url === "string" && url.startsWith("/")) open(url);
  };
  go(Notifications.getLastNotificationResponse());
  const sub = Notifications.addNotificationResponseReceivedListener(go);
  checkNewAlerts().catch(() => {});
  return () => sub.remove();
}

/** Aviso de prueba en este celular. */
export async function testNotify() {
  await channel();
  await Notifications.scheduleNotificationAsync({
    content: { title: "TCG Hits", body: tr("Los avisos están prendidos. Aquí te avisamos cuando se cumpla una de tus alertas de precio."), data: { url: "/alertas" } },
    trigger: Platform.OS === "android" ? { channelId: CHANNEL } : null,
  });
  return true;
}
