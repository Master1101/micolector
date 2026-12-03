// Web instalable (PWA): registra el service worker y expone el aviso de "Instalar app" del navegador.
import { useEffect, useState } from "react";
import { Platform } from "react-native";

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();

if (Platform.OS === "web" && typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // lo mostramos nosotros con un botón
    deferred = e as InstallPromptEvent;
    listeners.forEach((l) => l());
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    listeners.forEach((l) => l());
  });
}

export function registerServiceWorker() {
  if (Platform.OS !== "web" || typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  if (location.hostname === "localhost" && !location.port.startsWith("808")) return; // no en el servidor de desarrollo
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}

/** Ya se abrió como app instalada. */
export function isStandalone() {
  if (Platform.OS !== "web" || typeof window === "undefined") return true;
  return window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}

/** iPhone/iPad en Safari: no hay botón automático, se instala desde Compartir › Agregar a inicio. */
export function isIos() {
  if (Platform.OS !== "web" || typeof navigator === "undefined") return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function useInstallPrompt() {
  const [, bump] = useState(0);
  useEffect(() => {
    const l = () => bump((n) => n + 1);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
  return {
    canPrompt: deferred !== null,
    install: async () => {
      if (!deferred) return false;
      const ev = deferred;
      deferred = null;
      await ev.prompt();
      const { outcome } = await ev.userChoice;
      listeners.forEach((l) => l());
      return outcome === "accepted";
    },
  };
}
