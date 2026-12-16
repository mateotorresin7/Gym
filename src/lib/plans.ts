import type { PlanKind } from "@prisma/client";

import { addDays, addMonths, formatDate, formatMoney } from "./utils";

type PlanDuration = { durationDays: number; durationMonths: number | null };

/** "1 mes", "6 meses", "12 meses" o "45 días". */
export function durationLabel(plan: PlanDuration): string {
  if (plan.durationMonths) {
    const m = plan.durationMonths;
    if (m === 6) return "semestral";
    if (m === 12) return "anual";
    return m === 1 ? "mensual" : `${m} meses`;
  }
  return `${plan.durationDays} días`;
}

/**
 * Vencimiento de una cuota: en meses calendario si el plan es mensual,
 * semestral o anual (vence el mismo día del mes), o en días si es
 * personalizado. El último día de acceso es el anterior al "mismo día".
 */
export function membershipEnd(plan: PlanDuration, start: Date): Date {
  return plan.durationMonths ? addMonths(start, plan.durationMonths) : addDays(start, plan.durationDays);
}

/** Inicio de una cuota de la que sólo se sabe cuándo vence. */
export function membershipStart(plan: PlanDuration, end: Date): Date {
  return plan.durationMonths ? addMonths(end, -plan.durationMonths) : addDays(end, -plan.durationDays);
}

type PlanAvailability = {
  active: boolean;
  availableFrom: Date | null;
  availableUntil: Date | null;
};

/** Si el plan se puede vender en una fecha (activo y dentro de su vigencia). */
export function planIsAvailable(plan: PlanAvailability, at = new Date()): boolean {
  if (!plan.active) return false;
  if (plan.availableFrom && plan.availableFrom > at) return false;
  if (plan.availableUntil) {
    const until = new Date(plan.availableUntil);
    until.setHours(23, 59, 59, 999);
    if (until < at) return false;
  }
  return true;
}

export function availabilityLabel(plan: PlanAvailability): string | null {
  const { availableFrom: from, availableUntil: until } = plan;
  if (from && until) return `del ${formatDate(from)} al ${formatDate(until)}`;
  if (from) return `desde el ${formatDate(from)}`;
  if (until) return `hasta el ${formatDate(until)}`;
  return null;
}

export const PLAN_KIND_LABEL: Record<PlanKind, string> = {
  FREE_PASS: "Pase libre",
  SINGLE_DISCIPLINE: "Una modalidad",
  MULTI_DISCIPLINE: "Varias modalidades",
};

type PlanForOption = PlanDuration & {
  id: string;
  name: string;
  price: unknown;
  kind: PlanKind;
  disciplineCount: number | null;
  maxMembers: number;
  conditions: string | null;
  disciplines: { id: string }[];
};

/** Datos de un plan que necesitan los formularios de cobro (componente cliente). */
export function toPlanOption(p: PlanForOption) {
  return {
    id: p.id,
    name: p.name,
    price: formatMoney(p.price),
    priceValue: Number(p.price),
    durationLabel: durationLabel(p),
    kind: p.kind,
    disciplineIds: p.disciplines.map((d) => d.id),
    disciplineCount: p.disciplineCount,
    maxMembers: p.maxMembers,
    conditions: p.conditions,
  };
}

type MembershipForLabel = {
  plan: { kind: PlanKind | string; name: string };
  discipline?: { name: string } | null;
  disciplines?: { name: string }[];
} | null;

/** Etiqueta de la cuota para el kiosco, la ficha y el historial de asistencias. */
export function membershipLabel(m: MembershipForLabel): string | null {
  if (!m) return null;
  if (m.plan.kind === "FREE_PASS") return m.plan.name;
  if (m.plan.kind === "MULTI_DISCIPLINE")
    return `${m.plan.name} — ${(m.disciplines ?? []).map((d) => d.name).join(" + ") || "?"}`;
  return `${m.plan.name} — ${m.discipline?.name ?? "?"}`;
}
