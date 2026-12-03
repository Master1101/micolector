// Qué incluye cada plan. El plan del usuario vive en users.plan ('free' | 'pro').
// Interruptor: con la variable de entorno PRO_ABIERTO=1 todos usan lo de paga (útil para beta o promociones).

export type Period = "week" | "month" | "6m" | "12m";

/** Periodos de las gráficas de Explorar. Los de `pro` son del plan Coleccionista. */
export const PERIODS: { key: Period; label: string; weeks: number; pro: boolean }[] = [
  { key: "week", label: "Semana", weeks: 1, pro: false },
  { key: "month", label: "Mes", weeks: 4, pro: false },
  { key: "6m", label: "6 meses", weeks: 26, pro: true },
  { key: "12m", label: "12 meses", weeks: 52, pro: true },
];

/** Semanas que cubre el periodo gratis más largo: es lo que va en la respuesta pública (y cacheada) de /explore. */
export const FREE_WEEKS = Math.max(...PERIODS.filter((p) => !p.pro).map((p) => p.weeks));

export const proOpen = () => process.env.PRO_ABIERTO === "1";

export function periodOf(key: unknown) {
  return PERIODS.find((p) => p.key === key);
}

/** ¿Puede este plan usar el periodo? */
export function canUsePeriod(period: { pro: boolean }, plan: string | null | undefined) {
  return !period.pro || proOpen() || plan === "pro";
}
