import "server-only";

import type { Prisma } from "@prisma/client";

import { membershipLabel } from "./plans";
import { prisma } from "./prisma";
import { toNumber } from "./utils";

/**
 * Deuda = lo que falta pagar de cada cuota que lleva saldo y de cada cargo
 * suelto (matrícula, indumentaria…) no anulado. No se guarda: se calcula, así
 * un pago borrado o agregado la corrige solo.
 */

const membershipSelect = {
  id: true,
  memberId: true,
  price: true,
  discountAmount: true,
  startDate: true,
  endDate: true,
  plan: { select: { name: true, kind: true } },
  discipline: { select: { name: true } },
  disciplines: { select: { name: true } },
  payments: { select: { amount: true } },
} satisfies Prisma.MembershipSelect;

const chargeSelect = {
  id: true,
  memberId: true,
  concept: true,
  amount: true,
  discountAmount: true,
  date: true,
  dueSince: true,
  payments: { select: { amount: true } },
} satisfies Prisma.ChargeSelect;

type MembershipRow = Prisma.MembershipGetPayload<{ select: typeof membershipSelect }>;
type ChargeRow = Prisma.ChargeGetPayload<{ select: typeof chargeSelect }>;

export type DebtItem = {
  /** "m:<id>" (cuota) o "c:<id>" (cargo): lo que mandan los formularios. */
  ref: string;
  membershipId: string | null;
  chargeId: string | null;
  label: string;
  price: number;
  /** Ya restado de price. */
  discount: number;
  paid: number;
  due: number;
  startDate: Date;
  /** Desde cuándo se debe: de acá salen los días de atraso. */
  since: Date;
};

const sumPaid = (payments: { amount: unknown }[]) =>
  payments.reduce((acc, p) => acc + toNumber(p.amount), 0);
const round = (n: number) => Math.max(Math.round(n * 100) / 100, 0);

function fromMembership(m: MembershipRow): DebtItem {
  const price = toNumber(m.price);
  const paid = sumPaid(m.payments);
  return {
    ref: `m:${m.id}`,
    membershipId: m.id,
    chargeId: null,
    label: `cuota ${membershipLabel(m) ?? m.plan.name}`,
    price,
    discount: toNumber(m.discountAmount),
    paid,
    due: round(price - paid),
    startDate: m.startDate,
    since: m.startDate,
  };
}

function fromCharge(c: ChargeRow): DebtItem {
  const price = toNumber(c.amount);
  const paid = sumPaid(c.payments);
  return {
    ref: `c:${c.id}`,
    membershipId: null,
    chargeId: c.id,
    label: c.concept,
    price,
    discount: toNumber(c.discountAmount),
    paid,
    due: round(price - paid),
    startDate: c.date,
    since: c.dueSince ?? c.date,
  };
}

/** Lee "m:<id>" / "c:<id>" de un formulario. */
export function parseDebtRef(ref: string | null): { membershipId: string } | { chargeId: string } | null {
  if (!ref) return null;
  if (ref.startsWith("m:")) return { membershipId: ref.slice(2) };
  if (ref.startsWith("c:")) return { chargeId: ref.slice(2) };
  return null;
}

const oldest = (items: DebtItem[]) =>
  items.reduce<Date | null>((acc, i) => (!acc || i.since < acc ? i.since : acc), null);

const owes = (i: DebtItem) => i.due > 0.009;

function membershipWhere(gymId: string): Prisma.MembershipWhereInput {
  return { gymId, trackBalance: true, price: { gt: 0 }, status: { not: "CANCELLED" } };
}
function chargeWhere(gymId: string): Prisma.ChargeWhereInput {
  return { gymId, cancelled: false };
}

/** Cuotas y cargos con saldo de un alumno, del más viejo al más nuevo. */
export async function memberDebt(gymId: string, memberId: string) {
  const [memberships, charges] = await Promise.all([
    prisma.membership.findMany({ where: { ...membershipWhere(gymId), memberId }, select: membershipSelect }),
    prisma.charge.findMany({ where: { ...chargeWhere(gymId), memberId }, select: chargeSelect }),
  ]);
  const items = [...memberships.map(fromMembership), ...charges.map(fromCharge)]
    .filter(owes)
    .sort((a, b) => a.startDate.getTime() - b.startDate.getTime());
  return { total: items.reduce((acc, i) => acc + i.due, 0), since: oldest(items), items };
}

/** Saldo pendiente de cada cuota (aunque sea 0), para el historial. */
export async function membershipDueMap(gymId: string, memberId: string) {
  const rows = await prisma.membership.findMany({
    where: { ...membershipWhere(gymId), memberId },
    select: membershipSelect,
  });
  return new Map(rows.map((r) => [r.id, fromMembership(r)]));
}

/** Todos los alumnos que deben algo, de mayor a menor deuda. */
export async function listDebtors(gymId: string) {
  const memberSelect = { select: { id: true, firstName: true, lastName: true, dni: true, phone: true } };
  const [memberships, charges] = await Promise.all([
    prisma.membership.findMany({
      where: membershipWhere(gymId),
      select: { ...membershipSelect, member: memberSelect },
    }),
    prisma.charge.findMany({ where: chargeWhere(gymId), select: { ...chargeSelect, member: memberSelect } }),
  ]);

  type MemberInfo = (typeof memberships)[number]["member"];
  const byMember = new Map<string, { member: MemberInfo; total: number; items: DebtItem[] }>();
  const add = (memberId: string, member: MemberInfo, item: DebtItem) => {
    if (!owes(item)) return;
    const entry = byMember.get(memberId) ?? { member, total: 0, items: [] };
    entry.total += item.due;
    entry.items.push(item);
    byMember.set(memberId, entry);
  };
  for (const r of memberships) add(r.memberId, r.member, fromMembership(r));
  for (const c of charges) add(c.memberId, c.member, fromCharge(c));
  return [...byMember.values()]
    .map((d) => ({ ...d, since: oldest(d.items) }))
    .sort((a, b) => b.total - a.total);
}
