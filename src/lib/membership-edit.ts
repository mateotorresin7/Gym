import "server-only";

import type { Prisma } from "@prisma/client";

import { discountValue, type Discount } from "./discounts";
import { resolveDisciplines } from "./membership-service";
import { planIsAvailable } from "./plans";
import { formatDate, formatMoney, toNumber } from "./utils";

/**
 * Cambios sobre una cuota ya registrada: plan, descuento y cancelación de la
 * deuda. Reciben la transacción para que lectura y escritura vayan juntas.
 */
type Tx = Prisma.TransactionClient;

const round2 = (n: number) => Math.round(n * 100) / 100;

async function loadQuota(tx: Tx, gymId: string, memberId: string, id: string) {
  const quota = await tx.membership.findFirst({
    where: { id, memberId, gymId, status: { not: "CANCELLED" } },
    include: { plan: true, payments: { select: { amount: true } } },
  });
  if (!quota) throw new Error("La cuota elegida no existe.");
  const paid = quota.payments.reduce((acc, p) => acc + toNumber(p.amount), 0);
  return { quota, paid };
}

const NEXT_QUOTA_HINT = "Poné el descuento en la próxima cuota, desde «Renovar cuota».";

/**
 * Cambia el plan sin tocar las fechas. Con `useNewPrice` la cuota pasa a valer
 * lo que el plan nuevo (la diferencia queda como deuda); si no, conserva su
 * precio y el nuevo rige desde la próxima.
 */
export async function changeMembershipPlan(
  tx: Tx,
  input: {
    gymId: string;
    memberId: string;
    membershipId: string;
    planId: string;
    disciplineId?: string | null;
    disciplineIds?: string[];
    useNewPrice: boolean;
  },
) {
  const { quota, paid } = await loadQuota(tx, input.gymId, input.memberId, input.membershipId);
  if (quota.endDate < new Date())
    throw new Error("Esa cuota ya venció: elegí el plan nuevo al renovar.");
  if (quota.groupId) throw new Error("Es una cuota de plan familiar: el plan se cambia al renovar.");

  const plan = await tx.plan.findFirst({
    where: { id: input.planId, gymId: input.gymId },
    include: { disciplines: { select: { id: true } } },
  });
  if (!plan) throw new Error("El plan seleccionado no existe.");
  if (plan.id !== quota.planId && !planIsAvailable(plan))
    throw new Error("Ese plan no está disponible para la venta en esta fecha.");
  if (plan.maxMembers > 1) throw new Error("Los planes familiares se cargan al renovar.");
  const { disciplineId, disciplineIds } = await resolveDisciplines(tx, input.gymId, plan, input);

  // Cuota que venía paga de antes: su precio es sólo una referencia.
  const reprice = input.useNewPrice || !quota.trackBalance;
  const price = reprice ? toNumber(plan.price) : toNumber(quota.price);
  if (quota.trackBalance && price < paid)
    throw new Error(
      `Ya pagó ${formatMoney(paid)} por esta cuota y el plan nuevo vale menos. Elegí «Mantener el precio»: el nuevo rige desde la próxima cuota.`,
    );

  await tx.membership.update({
    where: { id: quota.id },
    data: {
      planId: plan.id,
      disciplineId,
      disciplines: { set: disciplineIds.map((id) => ({ id })) },
      price,
      // El descuento era sobre el precio anterior.
      ...(reprice
        ? { discountAmount: null, discountReason: null, promotionId: null, promotionReferralId: null }
        : {}),
    },
  });
  // Un link pendiente cobraría el plan o el saldo de antes.
  await tx.paymentLink.updateMany({
    where: {
      memberId: input.memberId,
      status: "PENDING",
      OR: [{ kind: "RENEWAL" }, { membershipId: quota.id }],
    },
    data: { status: "CANCELLED" },
  });
  return {
    planName: plan.name,
    endDate: quota.endDate,
    due: quota.trackBalance ? round2(Math.max(price - paid, 0)) : 0,
    /** Diferencia que el sistema no puede reclamar solo (cuota sin saldo). */
    untracked: !quota.trackBalance && input.useNewPrice,
  };
}

export type DebtTarget = { membershipId: string } | { chargeId: string };

/**
 * Pone, cambia o quita (percent y amount en 0) el descuento de una cuota o de
 * un cargo. Reemplaza al que tuviera: se calcula sobre el precio original.
 */
export async function setDiscount(
  tx: Tx,
  input: { gymId: string; memberId: string; target: DebtTarget; discount: Discount },
) {
  const { target, discount } = input;
  let current: { price: number; discount: number; paid: number };
  if ("membershipId" in target) {
    const { quota, paid } = await loadQuota(tx, input.gymId, input.memberId, target.membershipId);
    if (!quota.trackBalance)
      throw new Error(`Esa cuota no tiene saldo para descontar. ${NEXT_QUOTA_HINT}`);
    if (quota.groupId && toNumber(quota.price) === 0)
      throw new Error("Es parte de un plan familiar: el descuento va en la cuota del titular.");
    current = { price: toNumber(quota.price), discount: toNumber(quota.discountAmount), paid };
  } else {
    const { charge, paid } = await loadCharge(tx, input.gymId, input.memberId, target.chargeId);
    current = { price: toNumber(charge.amount), discount: toNumber(charge.discountAmount), paid };
  }

  const listPrice = round2(current.price + current.discount);
  const off = discountValue(listPrice, discount);
  const price = round2(listPrice - off);
  if (price < current.paid)
    throw new Error(
      `Ya pagó ${formatMoney(current.paid)} y con el descuento valdría ${formatMoney(price)}. ${NEXT_QUOTA_HINT}`,
    );

  const data = {
    discountAmount: off > 0 ? off : null,
    discountReason: off > 0 ? discount.reason : null,
  };
  if ("membershipId" in target)
    await tx.membership.update({
      where: { id: target.membershipId },
      data: { ...data, price, promotionId: null, promotionReferralId: null },
    });
  else await tx.charge.update({ where: { id: target.chargeId }, data: { ...data, amount: price } });
  await tx.paymentLink.updateMany({
    where: { ...target, status: "PENDING" },
    data: { status: "CANCELLED" },
  });
  return { price, off, due: round2(price - current.paid) };
}

async function loadCharge(tx: Tx, gymId: string, memberId: string, id: string) {
  const charge = await tx.charge.findFirst({
    where: { id, memberId, gymId, cancelled: false },
    include: { payments: { select: { amount: true } } },
  });
  if (!charge) throw new Error("El cargo elegido no existe.");
  return { charge, paid: charge.payments.reduce((acc, p) => acc + toNumber(p.amount), 0) };
}

/**
 * Cancela lo que falta pagar de una cuota o un cargo, sin registrar un pago:
 * no suma a la caja. Lo ya pagado queda, y la cuota sigue vigente.
 */
export async function cancelDebt(
  tx: Tx,
  input: {
    gymId: string;
    memberId: string;
    target: DebtTarget;
    reason: string;
    by: string;
  },
) {
  const note = (due: number) =>
    `Deuda de ${formatMoney(due)} cancelada el ${formatDate(new Date())} por ${input.by}: ${input.reason}`;
  const join = (previous: string | null, next: string) => [previous, next].filter(Boolean).join(" · ");

  if ("membershipId" in input.target) {
    const { quota, paid } = await loadQuota(tx, input.gymId, input.memberId, input.target.membershipId);
    const due = round2(toNumber(quota.price) - paid);
    if (!quota.trackBalance || due <= 0) throw new Error("Esa cuota no tiene deuda.");
    await tx.membership.update({
      where: { id: quota.id },
      data: { trackBalance: false, notes: join(quota.notes, note(due)) },
    });
    await tx.paymentLink.updateMany({
      where: { membershipId: quota.id, status: "PENDING" },
      data: { status: "CANCELLED" },
    });
    return due;
  }

  const { charge, paid } = await loadCharge(tx, input.gymId, input.memberId, input.target.chargeId);
  const due = round2(toNumber(charge.amount) - paid);
  if (due <= 0) throw new Error("Ese cargo no tiene deuda.");
  await tx.charge.update({
    where: { id: charge.id },
    data: { cancelled: true, notes: join(charge.notes, note(due)) },
  });
  await tx.paymentLink.updateMany({
    where: { chargeId: charge.id, status: "PENDING" },
    data: { status: "CANCELLED" },
  });
  return due;
}
