import "server-only";

import type { LeadStatus } from "@prisma/client";

import { eventTemplate, gymVars, sendEmail, type SendResult } from "./email";
import { renderHtml, renderText } from "./email-render";
import { getGym, type Gym } from "./gym";
import { prisma } from "./prisma";
import { addDays, calendarDaysUntil, formatDate, formatTime, formatWeekday } from "./utils";

export const LEAD_STATUS_LABEL: Record<LeadStatus, string> = {
  NEW: "Sin agendar",
  SCHEDULED: "Clase agendada",
  ATTENDED: "Vino a la prueba",
  NO_SHOW: "No vino",
  CONVERTED: "Se inscribió",
  LOST: "No siguió",
};

export const LEAD_STATUS_CLASS: Record<LeadStatus, string> = {
  NEW: "bg-sky-500/15 text-sky-300 ring-sky-500/30",
  SCHEDULED: "bg-violet-500/15 text-violet-300 ring-violet-500/30",
  ATTENDED: "bg-amber-500/15 text-amber-300 ring-amber-500/30",
  NO_SHOW: "bg-rose-500/15 text-rose-300 ring-rose-500/30",
  CONVERTED: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30",
  LOST: "bg-ink-800 text-ink-400 ring-ink-700",
};

/** Estados «abiertos»: todavía hay que hacer algo con el interesado. */
export const OPEN_STATUSES: LeadStatus[] = ["NEW", "SCHEDULED", "ATTENDED", "NO_SHOW"];

export const LOST_REASONS = [
  "Precio",
  "Horarios",
  "Eligió otra academia",
  "No respondió",
  "No le gustó la clase",
  "Lo va a pensar / más adelante",
  "Otro",
];

/** «Martes 15/12 a las 19:00, Boxeo — Técnica» */
export function trialLabel(session: { startsAt: Date; gymClass: { name: string } }) {
  const day = formatWeekday(session.startsAt);
  return `${day.charAt(0).toUpperCase()}${day.slice(1)} ${formatDate(session.startsAt).slice(0, 5)} a las ${formatTime(session.startsAt)}, ${session.gymClass.name}`;
}

/** Turnos de los próximos días para ofrecer como clase de prueba. */
export async function upcomingTrialSessions(gymId: string, days = 14) {
  const now = new Date();
  return prisma.classSession.findMany({
    where: { gymId, status: "SCHEDULED", startsAt: { gt: now, lt: addDays(now, days) } },
    select: {
      id: true,
      startsAt: true,
      capacity: true,
      gymClass: { select: { name: true, disciplineId: true, discipline: { select: { name: true } } } },
      _count: { select: { bookings: { where: { status: { not: "CANCELLED" } } }, trials: true } },
    },
    orderBy: { startsAt: "asc" },
  });
}

export async function listLeads(filter: "open" | "all" | LeadStatus) {
  const gym = await getGym();
  return prisma.lead.findMany({
    where: {
      gymId: gym.id,
      ...(filter === "open" ? { status: { in: OPEN_STATUSES } } : filter === "all" ? {} : { status: filter }),
    },
    include: {
      discipline: { select: { name: true, color: true } },
      trialSession: { select: { startsAt: true, gymClass: { select: { name: true } } } },
      member: { select: { id: true, firstName: true, lastName: true } },
    },
    orderBy: [{ trialAt: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }],
    take: 200,
  });
}

/** Embudo de los últimos `days` días (por fecha de alta del interesado). */
export async function leadFunnel(days = 90) {
  const gym = await getGym();
  const since = addDays(new Date(), -days);
  const rows = await prisma.lead.groupBy({
    by: ["status"],
    where: { gymId: gym.id, createdAt: { gte: since } },
    _count: { _all: true },
  });
  const count = (s: LeadStatus) => rows.find((r) => r.status === s)?._count._all ?? 0;
  const total = rows.reduce((acc, r) => acc + r._count._all, 0);
  const converted = count("CONVERTED");
  // Vinieron = los que ya pasaron por la clase (sigan abiertos, se hayan inscripto o no).
  const came = count("ATTENDED") + converted + count("LOST");
  return {
    days,
    total,
    byStatus: Object.fromEntries((Object.keys(LEAD_STATUS_LABEL) as LeadStatus[]).map((s) => [s, count(s)])) as Record<
      LeadStatus,
      number
    >,
    conversion: total ? converted / total : 0,
    came,
  };
}

type LeadForEmail = {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
  trialSession: { startsAt: Date; gymClass: { name: string } } | null;
};

/** Manda una plantilla de clase de prueba a un interesado (no es alumno todavía). */
export async function sendLeadEmail(
  gym: Gym,
  kind: "TRIAL_BOOKED" | "TRIAL_FOLLOWUP",
  lead: LeadForEmail,
  opts: { dedupeKey?: string; createdById?: string | null } = {},
): Promise<SendResult | "no-email" | "disabled"> {
  if (!lead.email) return "no-email";
  const template = await eventTemplate(gym.id, kind);
  if (!template?.enabled) return "disabled";
  const vars = {
    ...gymVars(gym),
    nombre: lead.firstName,
    apellido: lead.lastName,
    nombre_completo: `${lead.firstName} ${lead.lastName}`,
    clase_prueba: lead.trialSession ? trialLabel(lead.trialSession) : undefined,
  };
  const r = await sendEmail({
    gym,
    kind,
    to: lead.email,
    subject: renderText(template.subject, vars),
    html: renderHtml(template.body, vars, { qrSrc: null, gymName: gym.name }),
    text: renderText(template.body, vars),
    leadId: lead.id,
    templateId: template.id,
    dedupeKey: opts.dedupeKey ?? null,
    createdById: opts.createdById ?? null,
  });
  return r;
}

/**
 * Seguimiento automático (lo corre el cron de correos): a quienes vinieron a
 * la clase de prueba hace `days` días y todavía no se inscribieron.
 */
export async function runLeadFollowups(gym: Gym, today = new Date()) {
  const template = await eventTemplate(gym.id, "TRIAL_FOLLOWUP");
  if (!template?.enabled) return [];
  const days = template.days ?? 2;
  const leads = await prisma.lead.findMany({
    where: {
      gymId: gym.id,
      status: "ATTENDED",
      email: { not: null },
      attendedAt: { gte: addDays(today, -(days + 3)), lte: today },
    },
    include: { trialSession: { select: { startsAt: true, gymClass: { select: { name: true } } } } },
  });
  const out: { lead: string; result: string }[] = [];
  for (const l of leads) {
    const since = -calendarDaysUntil(l.attendedAt!, today);
    // Se acepta ponerse al día hasta 2 días tarde, si el cron no corrió.
    if (since < days || since > days + 2) continue;
    const r = await sendLeadEmail(gym, "TRIAL_FOLLOWUP", l, { dedupeKey: `trial-follow:${l.id}` });
    if (r !== "duplicate") out.push({ lead: `${l.firstName} ${l.lastName}`, result: r });
  }
  return out;
}

/** Turnos como opciones de los formularios (con lugares libres). */
export function toTrialSlots(sessions: Awaited<ReturnType<typeof upcomingTrialSessions>>) {
  return sessions.map((s) => {
    const used = s._count.bookings + s._count.trials;
    const left = s.capacity - used;
    return {
      id: s.id,
      label: `${formatWeekday(s.startsAt)} ${formatDate(s.startsAt).slice(0, 5)} ${formatTime(s.startsAt)} · ${s.gymClass.name}${left > 0 && left <= 3 ? ` (quedan ${left})` : ""}`,
      disciplineId: s.gymClass.disciplineId,
      full: left <= 0,
    };
  });
}
