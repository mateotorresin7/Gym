import "server-only";

import type { CheckInMethod } from "@prisma/client";

import { prisma } from "./prisma";
import { listDebtors, memberDebt } from "./debt";
import { getGym } from "./gym";
import {
  EXPIRING_SOON_DAYS,
  memberStatus,
  overdueDays,
  type MemberStatus,
} from "./membership";
import { planIsAvailable } from "./plans";
import { dniText, addDays } from "./utils";

/** Rango [desde, hasta) de un día calendario local. */
export function dayRange(date: Date) {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  const end = addDays(start, 1);
  return { start, end };
}

const latestMembership = {
  orderBy: { endDate: "desc" as const },
  take: 1,
  include: { plan: true },
};

/** Cuánto y desde cuándo debe cada alumno; los que no deben no figuran. */
export async function debtByMember(gymId: string) {
  return new Map((await listDebtors(gymId)).map((d) => [d.member.id, { total: d.total, since: d.since }]));
}

export type MemberWithStatus = Awaited<ReturnType<typeof listMembers>>[number];

export async function listMembers(opts: {
  search?: string;
  status?: MemberStatus | "ALL";
} = {}) {
  const gym = await getGym();
  const search = opts.search?.trim();

  const debtors = await debtByMember(gym.id);
  const members = await prisma.member.findMany({
    where: {
      gymId: gym.id,
      ...(search
        ? {
            OR: [
              { firstName: { contains: search, mode: "insensitive" } },
              { lastName: { contains: search, mode: "insensitive" } },
              { dni: { contains: search.replace(/\D/g, "") || search } },
              { email: { contains: search, mode: "insensitive" } },
              { phone: { contains: search } },
            ],
          }
        : {}),
    },
    include: { memberships: latestMembership },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
  });

  const withStatus = members.map((m) => {
    const current = m.memberships[0] ?? null;
    const owed = debtors.get(m.id);
    const debt = owed?.total ?? 0;
    return {
      ...m,
      currentMembership: current,
      debt,
      status: memberStatus(m, current, debt),
      overdueDays: overdueDays(current, owed?.since),
    };
  });

  if (!opts.status || opts.status === "ALL") return withStatus;
  return withStatus.filter((m) => m.status === opts.status);
}

export async function getMember(id: string) {
  const gym = await getGym();
  const member = await prisma.member.findFirst({
    where: { id, gymId: gym.id },
    include: {
      memberships: {
        include: { plan: true, discipline: true, disciplines: { select: { name: true } } },
        orderBy: { endDate: "desc" },
      },
      photo: { select: { updatedAt: true } },
      referredByMember: { select: { id: true, firstName: true, lastName: true } },
      referredByUser: { select: { name: true } },
      referrals: { select: { id: true, firstName: true, lastName: true } },
      leaves: { orderBy: { startedAt: "desc" }, take: 5 },
      payments: { orderBy: { paidAt: "desc" }, take: 20 },
      insurances: { orderBy: { endDate: "desc" }, include: { payment: { select: { amount: true } } } },
      charges: {
        orderBy: { date: "desc" },
        take: 15,
        include: { payments: { select: { amount: true } } },
      },
      attendances: {
        include: { discipline: true },
        orderBy: { checkedInAt: "desc" },
        take: 20,
      },
      bookings: {
        where: { status: { in: ["BOOKED", "ATTENDED"] } },
        include: { session: { include: { gymClass: true } } },
        orderBy: { createdAt: "desc" },
        take: 20,
      },
      graduations: {
        include: { discipline: true, rank: true, grantedBy: true },
        orderBy: { grantedAt: "desc" },
      },
    },
  });
  if (!member) return null;

  const current = member.memberships[0] ?? null;
  const { total, since } = await memberDebt(gym.id, member.id);
  return {
    ...member,
    currentMembership: current,
    status: memberStatus(member, current, total),
    overdueDays: overdueDays(current, since),
  };
}

export async function findMemberByDni(dni: string) {
  const gym = await getGym();
  const member = await prisma.member.findUnique({
    where: { gymId_dni: { gymId: gym.id, dni } },
    include: { memberships: latestMembership },
  });
  if (!member) return null;
  const current = member.memberships[0] ?? null;
  return { ...member, currentMembership: current, status: memberStatus(member, current) };
}

/** KPIs del panel: socios por estado, asistencias e ingresos del período. */
export async function dashboardStats() {
  const gym = await getGym();
  const now = new Date();
  const { start: todayStart, end: todayEnd } = dayRange(now);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const soon = addDays(now, EXPIRING_SOON_DAYS);
  // Los que deben cuentan como vencidos, no como activos ni por vencer.
  const debtorIds = [...(await debtByMember(gym.id)).keys()];

  const [
    total,
    active,
    expiring,
    suspended,
    attendancesToday,
    bookingsToday,
    revenueMonth,
    newThisMonth,
    freePassCount,
    singleDisciplineCount,
    byDiscipline,
  ] = await Promise.all([
    prisma.member.count({ where: { gymId: gym.id } }),
    prisma.member.count({
      where: {
        gymId: gym.id,
        suspended: false,
        id: { notIn: debtorIds },
        memberships: { some: { status: "ACTIVE", endDate: { gt: now } } },
      },
    }),
    prisma.member.count({
      where: {
        gymId: gym.id,
        suspended: false,
        id: { notIn: debtorIds },
        memberships: {
          some: { status: "ACTIVE", endDate: { gt: now, lte: soon } },
        },
      },
    }),
    prisma.member.count({ where: { gymId: gym.id, suspended: true } }),
    prisma.attendance.count({
      where: { gymId: gym.id, checkedInAt: { gte: todayStart, lt: todayEnd } },
    }),
    prisma.booking.count({
      where: {
        gymId: gym.id,
        status: { in: ["BOOKED", "ATTENDED"] },
        session: { startsAt: { gte: todayStart, lt: todayEnd } },
      },
    }),
    prisma.payment.aggregate({
      where: { gymId: gym.id, paidAt: { gte: monthStart } },
      _sum: { amount: true },
    }),
    prisma.member.count({
      where: { gymId: gym.id, joinedAt: { gte: monthStart } },
    }),
    prisma.membership.count({
      where: {
        gymId: gym.id,
        status: "ACTIVE",
        endDate: { gt: now },
        plan: { kind: "FREE_PASS" },
      },
    }),
    prisma.membership.count({
      where: {
        gymId: gym.id,
        status: "ACTIVE",
        endDate: { gt: now },
        plan: { kind: "SINGLE_DISCIPLINE" },
      },
    }),
    prisma.membership.groupBy({
      by: ["disciplineId"],
      where: { gymId: gym.id, status: "ACTIVE", endDate: { gt: now }, disciplineId: { not: null } },
      _count: { _all: true },
    }),
  ]);

  const disciplines = await prisma.discipline.findMany({
    where: { id: { in: byDiscipline.map((d) => d.disciplineId!) } },
    select: { id: true, name: true },
  });
  const disciplineName = new Map(disciplines.map((d) => [d.id, d.name]));

  return {
    total,
    active,
    expiring,
    inactive: Math.max(total - active - suspended, 0),
    suspended,
    attendancesToday,
    bookingsToday,
    revenueMonth: revenueMonth._sum.amount ?? 0,
    newThisMonth,
    freePassCount,
    singleDisciplineCount,
    byDiscipline: byDiscipline
      .map((d) => ({
        disciplineId: d.disciplineId!,
        name: disciplineName.get(d.disciplineId!) ?? "?",
        count: d._count._all,
      }))
      .sort((a, b) => b.count - a.count),
  };
}

/** Socios al día cuya cuota vence en los próximos `days` días. */
export async function expiringMembers(days = EXPIRING_SOON_DAYS) {
  const gym = await getGym();
  const now = new Date();
  const debtorIds = [...(await debtByMember(gym.id)).keys()];
  const memberships = await prisma.membership.findMany({
    where: {
      gymId: gym.id,
      status: "ACTIVE",
      endDate: { gt: now, lte: addDays(now, days) },
      member: { suspended: false, id: { notIn: debtorIds } },
    },
    include: { member: true, plan: true },
    orderBy: { endDate: "asc" },
  });
  return memberships;
}

/** Socios con la cuota vencida o con deuda, por apellido. */
export async function overdueMembers(limit = 50) {
  const gym = await getGym();
  const now = new Date();
  const debtors = await debtByMember(gym.id);
  const members = await prisma.member.findMany({
    where: {
      gymId: gym.id,
      suspended: false,
      OR: [
        { id: { in: [...debtors.keys()] } },
        { NOT: { memberships: { some: { status: "ACTIVE", endDate: { gt: now } } } } },
      ],
    },
    include: { memberships: latestMembership },
    orderBy: { lastName: "asc" },
    take: limit,
  });
  return members.map((m) => ({
    ...m,
    currentMembership: m.memberships[0] ?? null,
    debt: debtors.get(m.id)?.total ?? 0,
    overdueDays: overdueDays(m.memberships[0], debtors.get(m.id)?.since),
  }));
}

/** Sesiones de clase de un día con sus reservas. */
export async function sessionsOfDay(date: Date) {
  const gym = await getGym();
  const { start, end } = dayRange(date);
  return prisma.classSession.findMany({
    where: { gymId: gym.id, startsAt: { gte: start, lt: end } },
    include: {
      gymClass: true,
      trainer: true,
      bookings: {
        where: { status: { not: "CANCELLED" } },
        include: { member: true },
        orderBy: { createdAt: "asc" },
      },
      trials: {
        where: { status: { in: ["SCHEDULED", "ATTENDED", "NO_SHOW", "CONVERTED"] } },
        select: { id: true, firstName: true, lastName: true, status: true },
      },
    },
    orderBy: { startsAt: "asc" },
  });
}

/** Sesiones futuras agrupadas por día (agenda pública). */
export async function upcomingSessions(days = 7) {
  const gym = await getGym();
  const now = new Date();
  const sessions = await prisma.classSession.findMany({
    where: {
      gymId: gym.id,
      status: "SCHEDULED",
      startsAt: { gte: now, lt: addDays(now, days) },
    },
    include: {
      gymClass: { include: { discipline: true } },
      trainer: { select: { name: true } },
      _count: { select: { bookings: { where: { status: { not: "CANCELLED" } } } } },
    },
    orderBy: { startsAt: "asc" },
  });
  return sessions;
}

export async function listPlans(onlyActive = false) {
  const gym = await getGym();
  const plans = await prisma.plan.findMany({
    where: { gymId: gym.id, ...(onlyActive ? { active: true } : {}) },
    include: {
      disciplines: { select: { id: true, name: true } },
      _count: { select: { memberships: true } },
    },
    orderBy: [{ sortOrder: "asc" }, { price: "asc" }],
  });
  // "Activos" para cobrar = activos y dentro de su período de venta.
  return onlyActive ? plans.filter((p) => planIsAvailable(p)) : plans;
}

/** Alumnos para los selectores (quién recomendó, integrantes del grupo familiar). */
export async function memberOptions() {
  const gym = await getGym();
  const members = await prisma.member.findMany({
    where: { gymId: gym.id },
    select: { id: true, firstName: true, lastName: true, dni: true },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
  });
  return members.map((m) => ({ id: m.id, label: `${m.lastName}, ${m.firstName} · ${dniText(m.dni)}` }));
}

export async function staffOptions() {
  const gym = await getGym();
  const users = await prisma.user.findMany({
    where: { gymId: gym.id, active: true, role: { in: ["OWNER", "ADMIN", "TRAINER"] } },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  return users.map((u) => ({ id: u.id, label: u.name }));
}

export async function listClasses(onlyActive = false) {
  const gym = await getGym();
  return prisma.gymClass.findMany({
    where: { gymId: gym.id, ...(onlyActive ? { active: true } : {}) },
    include: { trainer: { select: { id: true, name: true } }, discipline: true },
    orderBy: { name: "asc" },
  });
}

export async function listDisciplines(onlyActive = false) {
  const gym = await getGym();
  return prisma.discipline.findMany({
    where: { gymId: gym.id, ...(onlyActive ? { active: true } : {}) },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
}

/** Disciplinas con sus grados configurados, para la pantalla de graduaciones. */
export async function listDisciplinesWithRanks() {
  const gym = await getGym();
  return prisma.discipline.findMany({
    where: { gymId: gym.id },
    include: { ranks: { orderBy: { sortOrder: "asc" } } },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
}

/** Últimas graduaciones registradas, opcionalmente filtradas por disciplina. */
export async function listGraduations(opts: { disciplineId?: string } = {}) {
  const gym = await getGym();
  return prisma.graduation.findMany({
    where: { gymId: gym.id, ...(opts.disciplineId ? { disciplineId: opts.disciplineId } : {}) },
    include: { member: true, discipline: true, rank: true, grantedBy: true },
    orderBy: { grantedAt: "desc" },
    take: 100,
  });
}

/** Asistencias de un alumno en una disciplina desde su última graduación ahí. */
export async function attendancesSinceLastGraduation(memberId: string, disciplineId: string) {
  const last = await prisma.graduation.findFirst({
    where: { memberId, disciplineId },
    orderBy: { grantedAt: "desc" },
  });
  return prisma.attendance.count({
    where: {
      memberId,
      disciplineId,
      checkedInAt: last ? { gt: last.grantedAt } : undefined,
    },
  });
}

export async function listStaff() {
  const gym = await getGym();
  return prisma.user.findMany({
    where: { gymId: gym.id, role: { in: ["OWNER", "ADMIN", "TRAINER"] } },
    orderBy: [{ role: "asc" }, { name: "asc" }],
  });
}

export async function listAttendances(
  date: Date,
  opts: { disciplineId?: string; method?: CheckInMethod } = {},
) {
  const gym = await getGym();
  const { start, end } = dayRange(date);
  return prisma.attendance.findMany({
    where: {
      gymId: gym.id,
      checkedInAt: { gte: start, lt: end },
      ...(opts.disciplineId
        ? opts.disciplineId === "FREE_PASS"
          ? { disciplineId: null }
          : { disciplineId: opts.disciplineId }
        : {}),
      ...(opts.method ? { method: opts.method } : {}),
    },
    include: {
      member: true,
      session: { include: { gymClass: true } },
      discipline: true,
    },
    orderBy: { checkedInAt: "desc" },
  });
}

export async function listPayments(opts: { from?: Date; to?: Date } = {}) {
  const gym = await getGym();
  return prisma.payment.findMany({
    where: {
      gymId: gym.id,
      ...(opts.from || opts.to
        ? { paidAt: { ...(opts.from ? { gte: opts.from } : {}), ...(opts.to ? { lt: opts.to } : {}) } }
        : {}),
    },
    include: { member: true, membership: { include: { plan: true } }, createdBy: true },
    orderBy: { paidAt: "desc" },
    take: 200,
  });
}

/** Estadísticas de asistencia de un socio: totales, del mes, del año, última y promedio semanal. */
export async function memberAttendanceStats(memberId: string) {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const yearStart = new Date(now.getFullYear(), 0, 1);

  const [total, month, year, last, member] = await Promise.all([
    prisma.attendance.count({ where: { memberId } }),
    prisma.attendance.count({ where: { memberId, checkedInAt: { gte: monthStart } } }),
    prisma.attendance.count({ where: { memberId, checkedInAt: { gte: yearStart } } }),
    prisma.attendance.findFirst({ where: { memberId }, orderBy: { checkedInAt: "desc" } }),
    prisma.member.findUnique({ where: { id: memberId }, select: { joinedAt: true } }),
  ]);

  const weeksSinceJoin = member
    ? Math.max(1, (now.getTime() - member.joinedAt.getTime()) / (7 * 24 * 60 * 60 * 1000))
    : 1;

  return {
    total,
    month,
    year,
    last: last?.checkedInAt ?? null,
    weeklyAverage: Math.round((total / weeksSinceJoin) * 10) / 10,
  };
}

/** Asistencias por día de los últimos `days` días (para el gráfico del panel). */
export async function attendanceSeries(days = 14) {
  const gym = await getGym();
  const { start } = dayRange(addDays(new Date(), -(days - 1)));
  const rows = await prisma.attendance.findMany({
    where: { gymId: gym.id, checkedInAt: { gte: start } },
    select: { checkedInAt: true },
  });

  const buckets = new Map<string, number>();
  for (let i = 0; i < days; i++) {
    const d = addDays(start, i);
    buckets.set(d.toDateString(), 0);
  }
  for (const r of rows) {
    const key = new Date(r.checkedInAt).toDateString();
    if (buckets.has(key)) buckets.set(key, (buckets.get(key) ?? 0) + 1);
  }
  return [...buckets.entries()].map(([key, count]) => ({
    date: new Date(key),
    count,
  }));
}

/**
 * Alumnos por modalidad: con cuota vigente hoy (no suspendidos) según la
 * disciplina de su plan, y asistencias de los últimos 30 días. El pase libre
 * se cuenta aparte, porque cubre todas; sus asistencias sí cuentan en la
 * disciplina de la clase a la que vinieron.
 */
export async function disciplineReport() {
  const gym = await getGym();
  const now = new Date();
  const since = addDays(now, -30);
  const [memberships, attendances] = await Promise.all([
    prisma.membership.findMany({
      where: {
        gymId: gym.id,
        status: "ACTIVE",
        startDate: { lte: now },
        endDate: { gt: now },
        member: { suspended: false },
      },
      select: {
        memberId: true,
        disciplineId: true,
        plan: { select: { kind: true } },
        disciplines: { select: { id: true } },
      },
    }),
    prisma.attendance.findMany({
      where: { gymId: gym.id, checkedInAt: { gte: since } },
      select: {
        memberId: true,
        disciplineId: true,
        session: { select: { gymClass: { select: { disciplineId: true } } } },
      },
    }),
  ]);

  const members = new Map<string, Set<string>>();
  const freePass = new Set<string>();
  for (const m of memberships) {
    if (m.plan.kind === "FREE_PASS") {
      freePass.add(m.memberId);
      continue;
    }
    const ids = m.plan.kind === "MULTI_DISCIPLINE" ? m.disciplines.map((d) => d.id) : [m.disciplineId];
    for (const id of ids) {
      if (!id) continue;
      if (!members.has(id)) members.set(id, new Set());
      members.get(id)!.add(m.memberId);
    }
  }

  const visits = new Map<string, { count: number; members: Set<string> }>();
  let unassigned = 0;
  for (const a of attendances) {
    const id = a.session?.gymClass.disciplineId ?? a.disciplineId;
    if (!id) {
      unassigned++;
      continue;
    }
    const v = visits.get(id) ?? { count: 0, members: new Set<string>() };
    v.count++;
    v.members.add(a.memberId);
    visits.set(id, v);
  }

  return {
    freePass: freePass.size,
    unassignedVisits: unassigned,
    of: (disciplineId: string) => ({
      members: members.get(disciplineId)?.size ?? 0,
      visits: visits.get(disciplineId)?.count ?? 0,
      visitors: visits.get(disciplineId)?.members.size ?? 0,
    }),
  };
}
