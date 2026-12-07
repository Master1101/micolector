// Cuántas alertas cumplidas no has visto: el número de la campanita. Lo comparten la campanita, la ficha y la lista.
import { useEffect, useState } from "react";
import { api } from "@/lib/api";

let unseen = 0;
const listeners = new Set<(n: number) => void>();

export function setUnseen(n: number) {
  if (n === unseen) return;
  unseen = n;
  listeners.forEach((l) => l(n));
}

/** Vuelve a pedir las alertas (la API revisa el precio actual) y actualiza el número. */
export function refreshUnseen() {
  return api.alerts().then((d) => { setUnseen(d.unseen); return d; });
}

export function useUnseen() {
  const [n, setN] = useState(unseen);
  useEffect(() => {
    setN(unseen);
    listeners.add(setN);
    return () => { listeners.delete(setN); };
  }, []);
  return n;
}
