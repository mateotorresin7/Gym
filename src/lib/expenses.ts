import "server-only";

import type { PaymentMethod } from "@prisma/client";

import { getGym } from "./gym";
import { prisma } from "./prisma";
import { addDays, parsePeriod, periodOf } from "./utils";

/** Categorías con las que arranca la academia; después se pueden agregar más. */
export const DEFAULT_EXPENSE_CATEGORIES = [
  "Alquiler",
  "Expensas",
  "Internet / WiFi",
  "Electricidad / Luz",
  "Seguros",
  "Sistema de gestión",
  "Publicidad y anuncios",
  "Gastos generales",
  "Otros gastos",
];

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  CASH: "Efectivo",
  TRANSFER: "Transferencia",
  CARD: "Tarjeta / débito",
  MERCADOPAGO: "Mercado Pago",
  OTHER: "Otro",
};

/** Crea las categorías por defecto la primera vez que se usa la sección. */
export async function ensureExpenseCategories(gymId: string) {
  const count = await prisma.expenseCategory.count({ where: { gymId } });
  if (count > 0) return;
  await prisma.expenseCategory.createMany({
    data: DEFAULT_EXPENSE_CATEGORIES.map((name, i) => ({ gymId, name, sortOrder: i })),
    skipDuplicates: true,
  });
}

function nextPeriod(period: string): string {
  const { start } = parsePeriod(period)!;
  return periodOf(new Date(start.getFullYear(), start.getMonth() + 1, 1));
}

/** Fecha de vencimiento de un recurrente en un mes (el día 31 cae al último día). */
function dueDateIn(period: string, dayOfMonth: number): Date {
  const { start, end } = parsePeriod(period)!;
  const lastDay = addDays(end, -1).getDate();
  return new Date(start.getFullYear(), start.getMonth(), Math.min(dayOfMonth, lastDay), 12);
}

/**
 * Genera los gastos recurrentes que falten hasta el mes actual, como
 * pendientes. Es idempotente: cada recurrente recuerda el último mes generado
 * y la base no admite dos gastos del mismo recurrente en el mismo mes.
 */
export async function generateRecurringExpenses(gymId: string, now = new Date()) {
  const current = periodOf(now);
  const recurring = await prisma.recurringExpense.findMany({
    where: { gymId, active: true },
  });

  for (const r of recurring) {
    let period = r.lastPeriod ? nextPeriod(r.lastPeriod) : r.startPeriod;
    let last = r.lastPeriod;
    // Tope de 24 meses por si un recurrente se cargó con un inicio muy viejo.
    for (let i = 0; i < 24 && period <= current; i++) {
      const due = dueDateIn(period, r.dayOfMonth);
      await prisma.expense.upsert({
        where: { recurringId_period: { recurringId: r.id, period } },
        create: {
          gymId,
          categoryId: r.categoryId,
          description: r.description,
          amount: r.amount,
          date: due,
          dueDate: due,
          method: r.method,
          status: "PENDING",
          recurringId: r.id,
          period,
        },
        update: {},
      });
      last = period;
      period = nextPeriod(period);
    }
    if (last !== r.lastPeriod) {
      await prisma.recurringExpense.update({ where: { id: r.id }, data: { lastPeriod: last } });
    }
  }
}

/** Gastos de un mes con su resumen e ingresos del mismo mes. */
export async function expensesOfMonth(period: string) {
  const gym = await getGym();
  const range = parsePeriod(period)!;

  const [expenses, income, categories] = await Promise.all([
    prisma.expense.findMany({
      where: { gymId: gym.id, date: { gte: range.start, lt: range.end } },
      include: {
        category: true,
        receipt: { select: { filename: true } },
        createdBy: { select: { name: true } },
      },
      orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    }),
    prisma.payment.aggregate({
      where: { gymId: gym.id, paidAt: { gte: range.start, lt: range.end } },
      _sum: { amount: true },
    }),
    prisma.expenseCategory.findMany({
      where: { gymId: gym.id },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: { _count: { select: { expenses: true, recurring: true } } },
    }),
  ]);

  let total = 0;
  let paid = 0;
  const byCategory = new Map<string, number>();
  for (const e of expenses) {
    const amount = Number(e.amount);
    total += amount;
    if (e.status === "PAID") paid += amount;
    byCategory.set(e.category.name, (byCategory.get(e.category.name) ?? 0) + amount);
  }
  const incomeTotal = Number(income._sum.amount ?? 0);

  return {
    expenses,
    categories,
    summary: {
      total,
      paid,
      pending: total - paid,
      income: incomeTotal,
      net: incomeTotal - total,
      byCategory: [...byCategory.entries()]
        .map(([name, amount]) => ({ name, amount }))
        .sort((a, b) => b.amount - a.amount),
    },
  };
}

/** Gastos pendientes vencidos o que vencen en los próximos días. */
export async function upcomingExpenses(days = 7) {
  const gym = await getGym();
  return prisma.expense.findMany({
    where: {
      gymId: gym.id,
      status: "PENDING",
      dueDate: { lte: addDays(new Date(), days) },
    },
    include: { category: true },
    orderBy: { dueDate: "asc" },
    take: 20,
  });
}

export async function listRecurringExpenses() {
  const gym = await getGym();
  return prisma.recurringExpense.findMany({
    where: { gymId: gym.id },
    include: { category: true },
    orderBy: [{ active: "desc" }, { dayOfMonth: "asc" }],
  });
}
