import { calendarDaysUntil, toDateInput } from "./utils";

/**
 * Seguro del alumno. Es independiente de las cuotas: no cambia el plan, ni la
 * deuda, ni si el alumno figura activo o vencido.
 * Sin dependencias del servidor: los formularios calculan el vencimiento en vivo.
 */

export const INSURANCE_NAME = "Seguro ECCO";
export const INSURANCE_MONTHS = 6;
/** Días de antelación con los que se marca "por vencer". */
export const INSURANCE_SOON_DAYS = 30;

export type InsuranceState = "NONE" | "ACTIVE" | "EXPIRING" | "EXPIRED";

/** Estado según el último seguro registrado (el de vencimiento más lejano). */
export function insuranceState(latest: { endDate: Date } | null | undefined): InsuranceState {
  if (!latest) return "NONE";
  const days = calendarDaysUntil(latest.endDate);
  if (days < 0) return "EXPIRED";
  return days <= INSURANCE_SOON_DAYS ? "EXPIRING" : "ACTIVE";
}

export const INSURANCE_LABEL: Record<InsuranceState, string> = {
  NONE: "Sin registrar",
  ACTIVE: "Vigente",
  EXPIRING: "Por vencer",
  EXPIRED: "Vencido",
};

export const INSURANCE_CLASS: Record<InsuranceState, string> = {
  NONE: "bg-zinc-500/15 text-zinc-300 ring-zinc-500/30",
  ACTIVE: "bg-emerald-500/15 text-emerald-400 ring-emerald-500/30",
  EXPIRING: "bg-amber-500/15 text-amber-400 ring-amber-500/30",
  EXPIRED: "bg-rose-500/15 text-rose-400 ring-rose-500/30",
};

/** Vencimiento (YYYY-MM-DD) de un seguro que empieza ese día: el 31/08 vence el 28/02. */
export function insuranceEnd(start: string): string {
  const [y, m, d] = start.split("-").map(Number);
  const end = new Date(Date.UTC(y, m - 1 + INSURANCE_MONTHS, 1));
  const lastDay = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
  end.setUTCDate(Math.min(d, lastDay));
  return end.toISOString().slice(0, 10);
}

/** Renovación: si el actual sigue vigente arranca cuando vence; si no, hoy. */
export function renewalStart(latest: { endDate: Date } | null | undefined): string {
  return latest && calendarDaysUntil(latest.endDate) > 0 ? toDateInput(latest.endDate) : toDateInput(new Date());
}
