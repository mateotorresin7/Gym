import "server-only";

import type { TeacherPayScheme } from "@prisma/client";
import { redirect } from "next/navigation";

import { requireUser, STAFF_ROLES } from "./auth";
import { prisma } from "./prisma";
import { addDaysYmd, dayStart } from "./reports";
import { formatTime, toDateInput, toNumber } from "./utils";

// Profesores: clases dadas por mes y cuánto corresponde pagarles. Las fechas
// se cortan en hora argentina, igual que en los informes.

export const PAY_SCHEME_LABEL: Record<TeacherPayScheme, string> = {
  NONE: "Sin liquidación",
  PER_CLASS: "Por clase dada",
  MONTHLY: "Sueldo mensual",
  PER_ATTENDANCE: "Por alumno presente",
};

/** Texto del valor según el esquema: "$ 8.000 por clase". */
export const PAY_RATE_SUFFIX: Record<TeacherPayScheme, string> = {
  NONE: "",
  PER_CLASS: "por clase",
  MONTHLY: "por mes",
  PER_ATTENDANCE: "por alumno presente",
};

export const PAYOUT_CATEGORY = "Profesores";

/** Mes actual (YYYY-MM) en hora argentina. */
export const currentPeriod = () => toDateInput(new Date()).slice(0, 7);

export function validPeriod(p: string | undefined): string {
  return p && /^\d{4}-(0[1-9]|1[0-2])$/.test(p) ? p : currentPeriod();
}

export function shiftPeriod(period: string, months: number): string {
  const [y, m] = period.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + months, 1));
  return d.toISOString().slice(0, 7);
}

export function periodBounds(period: string) {
  return { gte: dayStart(`${period}-01`), lt: dayStart(`${shiftPeriod(period, 1)}-01`) };
}

/** Último día del mes (YYYY-MM-DD), para fechar el gasto de la liquidación. */
export const periodLastDay = (period: string) => addDaysYmd(`${shiftPeriod(period, 1)}-01`, -1);

export function computePay(scheme: TeacherPayScheme, rate: number, classes: number, attendances: number) {
  switch (scheme) {
    case "PER_CLASS":
      return rate * classes;
    case "MONTHLY":
      return rate;
    case "PER_ATTENDANCE":
      return rate * attendances;
    default:
      return 0;
  }
}

export type TeacherSession = {
  id: string;
  startsAt: Date;
  className: string;
  disciplineName: string;
  color: string;
  status: "GIVEN" | "CANCELLED" | "UPCOMING";
  present: number;
  booked: number;
};

/**
 * Turnos del mes que dio (o tiene asignados) un profesor. Presentes = el
 * mayor entre las asistencias registradas en el turno y las reservas marcadas
 * «presente», porque recepción puede usar cualquiera de las dos.
 */
async function sessionsOf(gymId: string, period: string, userIds?: string[]) {
  const rows = await prisma.classSession.findMany({
    where: {
      gymId,
      startsAt: periodBounds(period),
      ...(userIds ? { trainerId: { in: userIds } } : { trainerId: { not: null } }),
    },
    select: {
      id: true,
      startsAt: true,
      status: true,
      trainerId: true,
      gymClass: { select: { name: true, color: true, discipline: { select: { name: true } } } },
      _count: { select: { attendances: true } },
      bookings: { select: { status: true } },
    },
    orderBy: { startsAt: "asc" },
  });
  const now = new Date();
  return rows.map((s) => {
    const attended = s.bookings.filter((b) => b.status === "ATTENDED").length;
    const session: TeacherSession = {
      id: s.id,
      startsAt: s.startsAt,
      className: s.gymClass.name,
      disciplineName: s.gymClass.discipline.name,
      color: s.gymClass.color,
      status: s.status === "CANCELLED" ? "CANCELLED" : s.startsAt <= now ? "GIVEN" : "UPCOMING",
      present: Math.max(s._count.attendances, attended),
      booked: s.bookings.filter((b) => b.status !== "CANCELLED").length,
    };
    return { trainerId: s.trainerId!, session };
  });
}

function summarize(sessions: TeacherSession[]) {
  const given = sessions.filter((s) => s.status === "GIVEN");
  return {
    given: given.length,
    cancelled: sessions.filter((s) => s.status === "CANCELLED").length,
    upcoming: sessions.filter((s) => s.status === "UPCOMING").length,
    attendances: given.reduce((acc, s) => acc + s.present, 0),
  };
}

const teacherSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  dni: true,
  bio: true,
  avatarUrl: true,
  active: true,
  canLogin: true,
  role: true,
  payScheme: true,
  payRate: true,
  bankAlias: true,
  teacherNotes: true,
  teachesDisciplines: { select: { id: true, name: true, color: true }, orderBy: { sortOrder: "asc" } },
} as const;

/** Profesores = usuarios con rol Entrenador, más quien haya dado clases ese mes. */
export async function teachersOverview(gymId: string, period: string) {
  const [teachers, rows, payouts] = await Promise.all([
    prisma.user.findMany({
      where: {
        gymId,
        OR: [
          { role: "TRAINER" },
          { sessions: { some: { startsAt: periodBounds(period) } } },
        ],
      },
      select: teacherSelect,
      orderBy: [{ active: "desc" }, { name: "asc" }],
    }),
    sessionsOf(gymId, period),
    prisma.teacherPayout.findMany({ where: { gymId, period } }),
  ]);

  return teachers.map((t) => {
    const sessions = rows.filter((r) => r.trainerId === t.id).map((r) => r.session);
    const stats = summarize(sessions);
    const rate = toNumber(t.payRate);
    return {
      teacher: t,
      ...stats,
      computed: computePay(t.payScheme, rate, stats.given, stats.attendances),
      payout: payouts.find((p) => p.userId === t.id) ?? null,
    };
  });
}

export async function teacherDetail(gymId: string, userId: string, period: string) {
  const teacher = await prisma.user.findFirst({ where: { id: userId, gymId }, select: teacherSelect });
  if (!teacher) return null;

  const [rows, payout, history, schedule] = await Promise.all([
    sessionsOf(gymId, period, [userId]),
    prisma.teacherPayout.findUnique({ where: { userId_period: { userId, period } } }),
    prisma.teacherPayout.findMany({ where: { userId }, orderBy: { period: "desc" }, take: 12 }),
    weeklySchedule(gymId, userId),
  ]);
  const sessions = rows.map((r) => r.session);
  const stats = summarize(sessions);
  const rate = toNumber(teacher.payRate);
  return {
    teacher,
    sessions,
    ...stats,
    rate,
    computed: computePay(teacher.payScheme, rate, stats.given, stats.attendances),
    payout,
    history,
    schedule,
  };
}

const WEEKDAY = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

/**
 * Horario semanal: los turnos de las próximas 2 semanas agrupados por día y
 * hora. Así refleja la grilla real (incluidas las suplencias ya cargadas).
 */
export async function weeklySchedule(gymId: string, userId: string) {
  const from = new Date();
  const to = new Date(from.getTime() + 14 * 86_400_000);
  const sessions = await prisma.classSession.findMany({
    where: { gymId, trainerId: userId, status: "SCHEDULED", startsAt: { gte: from, lt: to } },
    select: { startsAt: true, gymClass: { select: { name: true, color: true } } },
    orderBy: { startsAt: "asc" },
  });
  const slots = new Map<string, { weekday: number; label: string; time: string; className: string; color: string }>();
  for (const s of sessions) {
    // Día de la semana en hora argentina.
    const weekday = new Date(`${toDateInput(s.startsAt)}T12:00:00Z`).getUTCDay();
    const time = formatTime(s.startsAt);
    const key = `${weekday}-${time}-${s.gymClass.name}`;
    if (!slots.has(key)) {
      slots.set(key, { weekday, label: WEEKDAY[weekday], time, className: s.gymClass.name, color: s.gymClass.color });
    }
  }
  // Lunes primero.
  return [...slots.values()].sort(
    (a, b) => ((a.weekday + 6) % 7) - ((b.weekday + 6) % 7) || a.time.localeCompare(b.time),
  );
}

/** Un entrenador sólo puede ver su propia ficha; el resto del staff, todas. */
export async function requireTeacherAccess(teacherId: string) {
  const user = await requireUser(STAFF_ROLES);
  if (user.role === "TRAINER" && user.id !== teacherId) redirect("/admin?error=sin-permisos");
  return user;
}
