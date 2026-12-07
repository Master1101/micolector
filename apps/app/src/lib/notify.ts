// Avisos de alertas en la web: notificaciones push del navegador (Web Push).
// Windows/Mac/Linux: Chrome, Edge y Firefox muestran el aviso del sistema aunque la pestaña esté cerrada
// (con el navegador abierto o en segundo plano). Android: Chrome. iPhone/iPad: solo con la web agregada a la
// pantalla de inicio (iOS 16.4 o más nuevo). En el celular con la app (APK/iOS) se usa lib/notify.native.ts.
import { api } from "@/lib/api";
import { getLang, tr } from "@/lib/i18n";
import { isIos, isStandalone } from "@/lib/pwa";

/** on: este dispositivo recibe avisos · off: apagados · denied: el navegador los bloqueó · ios-install: falta agregar a inicio. */
export type NotifyState = "on" | "off" | "denied" | "unsupported" | "ios-install";

const supported = () =>
  typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

function keyBytes(b64: string) {
  const s = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

async function registration() {
  if (location.hostname === "localhost" && !location.port.startsWith("808")) throw new Error("dev");
  await navigator.serviceWorker.register("/sw.js");
  return navigator.serviceWorker.ready;
}

async function currentSub() {
  if (!supported()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager.getSubscription()) ?? null;
}

export async function notifyState(): Promise<NotifyState> {
  if (!supported()) return isIos() && !isStandalone() ? "ios-install" : "unsupported";
  if (Notification.permission === "denied") return "denied";
  if (Notification.permission !== "granted") return "off";
  return (await currentSub().catch(() => null)) ? "on" : "off";
}

/** Pide permiso, crea la suscripción y la manda a la API con el idioma y la moneda de este dispositivo. */
export async function enableNotify(currency: string): Promise<NotifyState> {
  if (!supported()) return notifyState();
  const perm = await Notification.requestPermission();
  if (perm !== "granted") return perm === "denied" ? "denied" : "off";
  const reg = await registration();
  const { key } = await api.pushKey();
  let sub = await reg.pushManager.getSubscription();
  // Si el sitio cambió de llave, la suscripción vieja ya no sirve.
  const old = sub?.options.applicationServerKey;
  if (sub && old && btoa(String.fromCharCode(...new Uint8Array(old))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") !== key) {
    await sub.unsubscribe().catch(() => {});
    sub = null;
  }
  // Si el servicio de avisos del navegador no contesta, no se queda esperando para siempre.
  sub ??= await Promise.race([
    reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }),
    new Promise<never>((_, no) => setTimeout(() => no(new Error(tr("El navegador no pudo conectarse a su servicio de avisos. Revisa tu conexión e intenta de nuevo."))), 20_000)),
  ]);
  await api.pushSubscribe({ subscription: sub.toJSON(), lang: getLang(), currency });
  return "on";
}

/** Apaga los avisos en este dispositivo (también al cerrar sesión). */
export async function disableNotify() {
  const sub = await currentSub().catch(() => null);
  if (!sub) return;
  await api.pushUnsubscribe(sub.endpoint).catch(() => {});
  await sub.unsubscribe().catch(() => {});
}

/** Al abrir la app con sesión: vuelve a mandar la suscripción (idioma/moneda al día, por si cambió la cuenta). */
export async function syncNotify(currency: string) {
  const sub = await currentSub().catch(() => null);
  if (!sub || Notification.permission !== "granted") return;
  await api.pushSubscribe({ subscription: sub.toJSON(), lang: getLang(), currency }).catch(() => {});
}

/** En la web los avisos llegan por el service worker (public/sw.js); aquí no hay nada que escuchar. */
export function startNotify(_open: (url: string) => void): () => void {
  return () => {};
}

/** En la web el servidor manda los avisos; solo la app del celular revisa por su cuenta. */
export async function checkNewAlerts() {}

/** Aviso de prueba: en la web lo manda el servidor a todos tus dispositivos con avisos prendidos. */
export async function testNotify() {
  const r = await api.pushTest();
  return r.sent > 0;
}
