import "server-only";

import type { Prisma } from "@prisma/client";

import { membershipLabel } from "./plans";
import { prisma } from "./prisma";
import { toNumber } from "./utils";

/**
 * Deuda = precio de cada cuota que lleva saldo menos los pagos asociados a ella.
 * No se guarda: se calcula, así un pago borrado o agregado la corrige solo.
 */

const membershipSelect = {
  id: true,
  memberId: true,
  price: true,
  startDate: true,
  endDate: true,
  plan: { select: { name: true, kind: true } },
  discipline: { select: { name: true } },
  disciplines: { select: { name: true } },
  payments: { select: { amount: true } },
} satisfies Prisma.MembershipSelect;

type Row = Prisma.MembershipGetPayload<{ select: typeof membershipSelect }>;

export type DebtItem = {
  membershipId: string;
  label: string;
  price: number;
  paid: number;
  due: number;
  startDate: Date;
  endDate: Date;
};

function toItem(m: Row): DebtItem {
  const price = toNumber(m.price);
  const paid = m.payments.reduce((acc, p) => acc + toNumber(p.amount), 0);
  return {
    membershipId: m.id,
    label: membershipLabel(m) ?? m.plan.name,
    price,
    paid,
    due: Math.max(Math.round((price - paid) * 100) / 100, 0),
    startDate: m.startDate,
    endDate: m.endDate,
  };
}

const owes = (i: DebtItem) => i.due > 0.009;

function baseWhere(gymId: string): Prisma.MembershipWhereInput {
  return { gymId, trackBalance: true, price: { gt: 0 }, status: { not: "CANCELLED" } };
}

/** Cuotas con saldo de un alumno, de la más vieja a la más nueva. */
export async function memberDebt(gymId: string, memberId: string) {
  const rows = await prisma.membership.findMany({
    where: { ...baseWhere(gymId), memberId },
    select: membershipSelect,
    orderBy: { startDate: "asc" },
  });
  const items = rows.map(toItem).filter(owes);
  return { total: items.reduce((acc, i) => acc + i.due, 0), items };
}

/** Saldo pendiente de cada cuota (aunque sea 0), para el historial. */
export async function membershipDueMap(gymId: string, memberId: string) {
  const rows = await prisma.membership.findMany({
    where: { ...baseWhere(gymId), memberId },
    select: membershipSelect,
  });
  return new Map(rows.map((r) => [r.id, toItem(r)]));
}

/** Todos los alumnos que deben algo, de mayor a menor deuda. */
export async function listDebtors(gymId: string) {
  const rows = await prisma.membership.findMany({
    where: baseWhere(gymId),
    select: {
      ...membershipSelect,
      member: { select: { id: true, firstName: true, lastName: true, dni: true, phone: true } },
    },
  });

  const byMember = new Map<
    string,
    { member: (typeof rows)[number]["member"]; total: number; items: DebtItem[] }
  >();
  for (const r of rows) {
    const item = toItem(r);
    if (!owes(item)) continue;
    const entry = byMember.get(r.memberId) ?? { member: r.member, total: 0, items: [] };
    entry.total += item.due;
    entry.items.push(item);
    byMember.set(r.memberId, entry);
  }
  return [...byMember.values()].sort((a, b) => b.total - a.total);
}
