import "server-only";

import type { PaymentMethod, ReferralSource } from "@prisma/client";

import { INSURANCE_NAME } from "./insurance";
import { prisma } from "./prisma";
import { toDateInput } from "./utils";

// ---------------------------------------------------------------- Fechas
// Los informes cortan los días en la hora de la academia (Argentina, UTC−3
// todo el año), no en la del servidor, que en producción corre en UTC.

const OFFSET = "-03:00";

/** Medianoche (hora argentina) de un día YYYY-MM-DD. */
export function dayStart(ymd: string): Date {
  return new Date(`${ymd}T00:00:00${OFFSET}`);
}

export function addDaysYmd(ymd: string, days: number): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function parts(ymd: string) {
  const [y, m, d] = ymd.split("-").map(Number);
  return { y, m, d };
}

function ymdOf(y: number, m: number, d: number): string {
  // Normaliza mes fuera de rango (m = 0 → diciembre del año anterior).
  const date = new Date(Date.UTC(y, m - 1, 1));
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(d, last));
  return date.toISOString().slice(0, 10);
}

export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;

export type Period = { from: string; to: string };

/** [desde, hasta) en Date para un período de días inclusivo. */
export function periodRange(p: Period) {
  return { gte: dayStart(p.from), lt: dayStart(addDaysYmd(p.to, 1)) };
}

export const PRESETS = {
  hoy: "Hoy",
  semana: "Esta semana",
  mes: "Mes a la fecha",
  "mes-anterior": "Mes anterior",
  "30d": "Últimos 30 días",
  anio: "Año a la fecha",
  custom: "Personalizado",
} as const;
export type Preset = keyof typeof PRESETS;

export const COMPARE = {
  prev: "Período anterior",
  year: "Mismo período del año pasado",
  custom: "Otro período",
  none: "Sin comparar",
} as const;
export type CompareMode = keyof typeof COMPARE;

const isYmd = (s: string | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

/** Período elegido y el que se le compara, desde los parámetros de la URL. */
export function resolvePeriods(params: {
  p?: string;
  from?: string;
  to?: string;
  cmp?: string;
  from2?: string;
  to2?: string;
}): { preset: Preset; compare: CompareMode; a: Period; b: Period | null } {
  const today = toDateInput(new Date());
  const t = parts(today);
  const preset: Preset = params.p && params.p in PRESETS ? (params.p as Preset) : "mes";
  const compare: CompareMode = params.cmp && params.cmp in COMPARE ? (params.cmp as CompareMode) : "prev";

  let a: Period;
  let prev: Period;
  switch (preset) {
    case "hoy":
      a = { from: today, to: today };
      prev = { from: addDaysYmd(today, -1), to: addDaysYmd(today, -1) };
      break;
    case "semana": {
      // Semana de lunes a hoy; se compara con los mismos días de la anterior.
      const dow = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7;
      a = { from: addDaysYmd(today, -dow), to: today };
      prev = { from: addDaysYmd(a.from, -7), to: addDaysYmd(today, -7) };
      break;
    }
    case "mes-anterior": {
      a = { from: ymdOf(t.y, t.m - 1, 1), to: ymdOf(t.y, t.m - 1, 31) };
      prev = { from: ymdOf(t.y, t.m - 2, 1), to: ymdOf(t.y, t.m - 2, 31) };
      break;
    }
    case "30d":
      a = { from: addDaysYmd(today, -29), to: today };
      prev = { from: addDaysYmd(today, -59), to: addDaysYmd(today, -30) };
      break;
    case "anio":
      a = { from: `${t.y}-01-01`, to: today };
      prev = { from: `${t.y - 1}-01-01`, to: ymdOf(t.y - 1, t.m, t.d) };
      break;
    case "custom": {
      let from = isYmd(params.from) ? params.from : ymdOf(t.y, t.m, 1);
      let to = isYmd(params.to) ? params.to : today;
      if (to < from) [from, to] = [to, from];
      a = { from, to };
      const len = daysBetween(from, to);
      prev = { from: addDaysYmd(from, -len), to: addDaysYmd(from, -1) };
      break;
    }
    default: {
      // Mes a la fecha: contra los mismos días del mes anterior.
      a = { from: ymdOf(t.y, t.m, 1), to: today };
      // ymdOf ajusta el día: el 31 contra un mes de 30 compara hasta el 30.
      prev = { from: ymdOf(t.y, t.m - 1, 1), to: ymdOf(t.y, t.m - 1, t.d) };
    }
  }

  let b: Period | null = prev;
  if (compare === "none") b = null;
  if (compare === "year") {
    const f = parts(a.from);
    const e = parts(a.to);
    b = { from: ymdOf(f.y - 1, f.m, f.d), to: ymdOf(e.y - 1, e.m, e.d) };
  }
  if (compare === "custom") {
    let from = isYmd(params.from2) ? params.from2 : prev.from;
    let to = isYmd(params.to2) ? params.to2 : prev.to;
    if (to < from) [from, to] = [to, from];
    b = { from, to };
  }
  return { preset, compare, a, b };
}

// ---------------------------------------------------------------- Ventas

export type SalesSummary = Awaited<ReturnType<typeof salesSummary>>;

export async function salesSummary(gymId: string, period: Period) {
  const range = periodRange(period);
  const [payments, quotas, newMembers] = await Promise.all([
    prisma.payment.findMany({
      where: { gymId, paidAt: range },
      select: {
        id: true,
        amount: true,
        method: true,
        paidAt: true,
        concept: true,
        member: { select: { id: true, firstName: true, lastName: true } },
        createdBy: { select: { name: true } },
        insurance: { select: { id: true } },
        membership: { select: { plan: { select: { name: true } } } },
        sale: { select: { id: true } },
        chargeId: true,
      },
      orderBy: [{ paidAt: "desc" }, { createdAt: "desc" }],
    }),
    prisma.membership.findMany({
      where: { gymId, createdAt: range, status: { not: "CANCELLED" }, price: { gt: 0 } },
      select: { discountAmount: true, promotionId: true },
    }),
    prisma.member.count({ where: { gymId, joinedAt: range } }),
  ]);

  let total = 0;
  const byMethod = new Map<PaymentMethod, number>();
  const byPlan = new Map<string, number>();
  const byDay = new Map<string, number>();
  const rows = [];
  for (const p of payments) {
    const amount = Number(p.amount);
    total += amount;
    byMethod.set(p.method, (byMethod.get(p.method) ?? 0) + amount);
    const plan =
      p.membership?.plan.name ??
      (p.insurance
        ? INSURANCE_NAME
        : p.sale
          ? "Ventas de productos"
          : p.chargeId
            ? "Cargos y deudas"
            : "Otros cobros");
    byPlan.set(plan, (byPlan.get(plan) ?? 0) + amount);
    const day = toDateInput(p.paidAt);
    byDay.set(day, (byDay.get(day) ?? 0) + amount);
    rows.push({ ...p, amount, group: plan });
  }

  const days: { date: string; amount: number }[] = [];
  for (let d = period.from; d <= period.to && days.length < 400; d = addDaysYmd(d, 1))
    days.push({ date: d, amount: byDay.get(d) ?? 0 });

  return {
    total,
    count: payments.length,
    /** Cada cobro, del más nuevo al más viejo. */
    payments: rows,
    average: payments.length ? total / payments.length : 0,
    quotas: quotas.length,
    discounts: quotas.reduce((acc, q) => acc + Number(q.discountAmount ?? 0), 0),
    promotionUses: quotas.filter((q) => q.promotionId).length,
    newMembers,
    byMethod: [...byMethod.entries()].map(([method, amount]) => ({ method, amount })),
    byPlan: [...byPlan.entries()]
      .map(([name, amount]) => ({ name, amount }))
      .sort((x, y) => y.amount - x.amount),
    days,
  };
}

// ---------------------------------------------------------------- Alumnos

/** Días sin cuota nueva después del vencimiento para contar que no renovó. */
export const RENEWAL_GRACE_DAYS = 30;

const MONTHS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

export type MonthRow = {
  month: number;
  label: string;
  /** El mes todavía no empezó. */
  future: boolean;
  joined: number;
  leaves: number;
  /** Alumnos con cuota vigente (y no dados de baja) al cierre del mes. */
  active: number | null;
  /** Cuotas que vencieron en el mes sin renovar en los 30 días siguientes. */
  notRenewed: number | null;
  /** Vencieron en el mes y todavía están dentro del plazo para renovar. */
  pendingRenewal: number;
};

export async function membersReport(gymId: string, year: number) {
  const today = toDateInput(new Date());
  const yearStart = dayStart(`${year}-01-01`);
  const yearEnd = dayStart(`${year + 1}-01-01`);
  const graceEnd = dayStart(addDaysYmd(`${year + 1}-01-01`, RENEWAL_GRACE_DAYS + 1));

  const [joined, leaves, memberships, sources, referrers] = await Promise.all([
    prisma.member.findMany({
      where: { gymId, joinedAt: { gte: yearStart, lt: yearEnd } },
      select: { joinedAt: true },
    }),
    prisma.memberLeave.findMany({
      where: { gymId, OR: [{ endedAt: null }, { endedAt: { gte: yearStart } }], startedAt: { lt: yearEnd } },
      select: { memberId: true, startedAt: true, endedAt: true, reason: true },
    }),
    prisma.membership.findMany({
      where: {
        gymId,
        status: { not: "CANCELLED" },
        endDate: { gte: yearStart },
        startDate: { lt: graceEnd },
      },
      select: { memberId: true, startDate: true, endDate: true },
      orderBy: { startDate: "asc" },
    }),
    prisma.member.groupBy({
      by: ["referralSource"],
      where: { gymId, joinedAt: { gte: yearStart, lt: yearEnd } },
      _count: true,
    }),
    prisma.member.groupBy({
      by: ["referredByMemberId"],
      where: { gymId, joinedAt: { gte: yearStart, lt: yearEnd }, referredByMemberId: { not: null } },
      _count: true,
      orderBy: { _count: { referredByMemberId: "desc" } },
      take: 8,
    }),
  ]);

  const staffReferrals = await prisma.member.groupBy({
    by: ["referredByUserId"],
    where: { gymId, joinedAt: { gte: yearStart, lt: yearEnd }, referredByUserId: { not: null } },
    _count: true,
  });
  const [refMembers, refUsers] = await Promise.all([
    prisma.member.findMany({
      where: { id: { in: referrers.map((r) => r.referredByMemberId!) } },
      select: { id: true, firstName: true, lastName: true },
    }),
    prisma.user.findMany({
      where: { id: { in: staffReferrals.map((r) => r.referredByUserId!) } },
      select: { id: true, name: true },
    }),
  ]);

  const byMember = new Map<string, { startDate: Date; endDate: Date }[]>();
  for (const m of memberships) {
    const list = byMember.get(m.memberId) ?? [];
    list.push(m);
    byMember.set(m.memberId, list);
  }

  const onLeave = (memberId: string, at: Date) =>
    leaves.some((l) => l.memberId === memberId && l.startedAt <= at && (!l.endedAt || l.endedAt > at));

  const months: MonthRow[] = [];
  for (let i = 0; i < 12; i++) {
    const first = `${year}-${String(i + 1).padStart(2, "0")}-01`;
    const next = i === 11 ? `${year + 1}-01-01` : `${year}-${String(i + 2).padStart(2, "0")}-01`;
    const from = dayStart(first);
    const to = dayStart(next);
    const future = first > today;

    // Activos al cierre del mes (o hoy, si es el mes en curso).
    let active: number | null = null;
    if (!future) {
      const at = next > today ? new Date() : new Date(to.getTime() - 1);
      active = 0;
      for (const [memberId, list] of byMember)
        if (list.some((m) => m.startDate <= at && m.endDate > at) && !onLeave(memberId, at)) active++;
    }

    // No renovaron: alguna cuota venció en el mes y no empezó otra hasta 30 días después.
    let notRenewed = 0;
    let pending = 0;
    for (const [, list] of byMember) {
      // Sólo las que ya vencieron: las que vencen más adelante en el mes todavía no cuentan.
      const now = new Date();
      const ended = list.filter((m) => m.endDate >= from && m.endDate < to && m.endDate <= now);
      if (!ended.length) continue;
      const last = ended.reduce((x, y) => (y.endDate > x.endDate ? y : x));
      const deadline = new Date(last.endDate.getTime() + RENEWAL_GRACE_DAYS * 86_400_000);
      const renewed = list.some(
        (m) => m.startDate > last.startDate && m.endDate > last.endDate && m.startDate <= deadline,
      );
      if (renewed) continue;
      if (deadline > new Date()) pending++;
      else notRenewed++;
    }

    months.push({
      month: i + 1,
      label: MONTHS[i],
      future,
      joined: joined.filter((m) => m.joinedAt >= from && m.joinedAt < to).length,
      leaves: leaves.filter((l) => l.startedAt >= from && l.startedAt < to).length,
      active,
      notRenewed: future ? null : notRenewed,
      pendingRenewal: future ? 0 : pending,
    });
  }

  const reasons = new Map<string, number>();
  for (const l of leaves)
    if (l.startedAt >= yearStart && l.startedAt < yearEnd)
      reasons.set(l.reason, (reasons.get(l.reason) ?? 0) + 1);

  return {
    months,
    totals: {
      joined: joined.length,
      leaves: [...reasons.values()].reduce((a, b) => a + b, 0),
      notRenewed: months.reduce((a, m) => a + (m.notRenewed ?? 0), 0),
    },
    sources: sources
      .map((s) => ({ source: s.referralSource as ReferralSource | null, count: s._count }))
      .sort((a, b) => b.count - a.count),
    topMembers: referrers.map((r) => {
      const m = refMembers.find((x) => x.id === r.referredByMemberId);
      return { id: r.referredByMemberId!, name: m ? `${m.firstName} ${m.lastName}` : "?", count: r._count };
    }),
    topStaff: staffReferrals
      .map((r) => ({ name: refUsers.find((u) => u.id === r.referredByUserId)?.name ?? "?", count: r._count }))
      .sort((a, b) => b.count - a.count),
    reasons: [...reasons.entries()].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count),
  };
}

// ---------------------------------------------------------------- Finanzas

export async function financeReport(gymId: string, year: number) {
  const from = dayStart(`${year - 1}-01-01`);
  const to = dayStart(`${year + 1}-01-01`);
  const [payments, expenses] = await Promise.all([
    prisma.payment.findMany({ where: { gymId, paidAt: { gte: from, lt: to } }, select: { amount: true, paidAt: true } }),
    prisma.expense.findMany({
      where: { gymId, date: { gte: from, lt: to } },
      select: { amount: true, date: true, category: { select: { name: true } } },
    }),
  ]);

  // Clave "AAAA-MM" en hora argentina.
  const key = (d: Date) => toDateInput(d).slice(0, 7);
  const income = new Map<string, number>();
  const spent = new Map<string, number>();
  const categories = new Map<string, Map<string, number>>();
  for (const p of payments) income.set(key(p.paidAt), (income.get(key(p.paidAt)) ?? 0) + Number(p.amount));
  for (const e of expenses) {
    // Los gastos se fechan al mediodía del día elegido; se toma ese día.
    const k = toDateInput(e.date).slice(0, 7);
    spent.set(k, (spent.get(k) ?? 0) + Number(e.amount));
    const cat = categories.get(k) ?? new Map<string, number>();
    cat.set(e.category.name, (cat.get(e.category.name) ?? 0) + Number(e.amount));
    categories.set(k, cat);
  }

  const month = (period: string) => {
    const inc = income.get(period) ?? 0;
    const exp = spent.get(period) ?? 0;
    return { period, income: inc, expenses: exp, net: inc - exp };
  };
  const months = Array.from({ length: 12 }, (_, i) => ({
    ...month(`${year}-${String(i + 1).padStart(2, "0")}`),
    label: MONTHS[i],
  }));

  const yearCats = new Map<string, number>();
  for (const [k, cats] of categories)
    if (k.startsWith(`${year}-`)) for (const [name, amount] of cats) yearCats.set(name, (yearCats.get(name) ?? 0) + amount);

  const sum = (rows: { income: number; expenses: number; net: number }[]) =>
    rows.reduce((a, r) => ({ income: a.income + r.income, expenses: a.expenses + r.expenses, net: a.net + r.net }), {
      income: 0,
      expenses: 0,
      net: 0,
    });
  const lastYear = Array.from({ length: 12 }, (_, i) => month(`${year - 1}-${String(i + 1).padStart(2, "0")}`));

  return {
    months,
    total: sum(months),
    totalLastYear: sum(lastYear),
    /** Para comparar un mes contra el anterior y contra el mismo mes del año pasado. */
    month,
    categoriesOf: (period: string) =>
      [...(categories.get(period) ?? new Map<string, number>()).entries()]
        .map(([name, amount]) => ({ name, amount }))
        .sort((a, b) => b.amount - a.amount),
    yearCategories: [...yearCats.entries()].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount),
  };
}
