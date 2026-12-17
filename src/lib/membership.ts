import { calendarDaysUntil, daysUntil } from "./utils";

/** Días de antelación con los que una cuota se considera "por vencer". */
export const EXPIRING_SOON_DAYS = 7;

export type MemberStatus = "ACTIVE" | "EXPIRING" | "INACTIVE" | "SUSPENDED";

export type MembershipLike = {
  endDate: Date | string;
  status: "ACTIVE" | "EXPIRED" | "CANCELLED";
} | null | undefined;

/**
 * Estado del socio derivado de su última membresía.
 * No se guarda en base: se calcula siempre para que nunca quede desactualizado.
 *
 * Con `debt` (lo que debe) figura vencido aunque la cuota siga en fecha. Es lo
 * que se muestra; para permitir ingresos o reservas se llama sin la deuda.
 */
export function memberStatus(
  member: { suspended: boolean },
  latest: MembershipLike,
  debt = 0,
): MemberStatus {
  if (member.suspended) return "SUSPENDED";
  if (debt > 0) return "INACTIVE";
  if (!latest || latest.status === "CANCELLED") return "INACTIVE";

  const days = daysUntil(latest.endDate);
  if (days < 0) return "INACTIVE";
  if (days <= EXPIRING_SOON_DAYS) return "EXPIRING";
  return "ACTIVE";
}

/**
 * Días de atraso de un alumno vencido: desde que venció la cuota o desde que
 * debe, lo que sea más viejo. `null` si no hay desde cuándo contar.
 */
export function overdueDays(latest: MembershipLike, debtSince?: Date | null): number | null {
  const late = [
    latest && latest.status !== "CANCELLED" ? -calendarDaysUntil(latest.endDate) : -1,
    debtSince ? -calendarDaysUntil(debtSince) : -1,
  ].filter((d) => d >= 0);
  return late.length ? Math.max(...late) : null;
}

/** "Vencido hace 12 días"; sin días, sólo "Vencido". */
export function overdueLabel(days: number | null | undefined): string {
  if (days === null || days === undefined) return "Vencido";
  if (days === 0) return "Vencido desde hoy";
  return `Vencido hace ${days} día${days === 1 ? "" : "s"}`;
}

/** Etiqueta del estado, con los días de atraso si está vencido. */
export function statusText(m: { status: MemberStatus; overdueDays: number | null }): string {
  return m.status === "INACTIVE" ? overdueLabel(m.overdueDays) : STATUS_LABEL[m.status];
}

export const STATUS_LABEL: Record<MemberStatus, string> = {
  ACTIVE: "Activo",
  EXPIRING: "Por vencer",
  INACTIVE: "Vencido",
  SUSPENDED: "Suspendido",
};

export const STATUS_CLASS: Record<MemberStatus, string> = {
  ACTIVE: "bg-emerald-500/15 text-emerald-400 ring-emerald-500/30",
  EXPIRING: "bg-amber-500/15 text-amber-400 ring-amber-500/30",
  INACTIVE: "bg-rose-500/15 text-rose-400 ring-rose-500/30",
  SUSPENDED: "bg-zinc-500/15 text-zinc-400 ring-zinc-500/30",
};

/** Mensaje para el kiosco de asistencia según el estado. */
export function checkInMessage(status: MemberStatus, endDate?: Date | string) {
  switch (status) {
    case "ACTIVE":
      return { ok: true, title: "¡Bienvenido!", detail: "Asistencia registrada." };
    case "EXPIRING": {
      const d = endDate ? daysUntil(endDate) : 0;
      return {
        ok: true,
        title: "¡Bienvenido!",
        detail: `Atención: tu cuota vence en ${d} día${d === 1 ? "" : "s"}.`,
      };
    }
    case "INACTIVE":
      return {
        ok: false,
        title: "Cuota vencida",
        detail: "Pasá por recepción para renovar tu membresía.",
      };
    case "SUSPENDED":
      return {
        ok: false,
        title: "Cuenta suspendida",
        detail: "Consultá en recepción.",
      };
  }
}
