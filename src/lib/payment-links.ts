import "server-only";

import { randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";

import { appUrl, recipientOf } from "./email";
import type { Gym } from "./gym";
import { createPreference, mpMode } from "./mercadopago";
import { assignMembership } from "./membership-service";
import { notifyPayment } from "./notifications";
import { membershipLabel, planIsAvailable } from "./plans";
import { prisma } from "./prisma";
import { addDays, formatMoney, toNumber } from "./utils";

/** Días que un link queda disponible para pagar. */
export const LINK_DAYS = 10;

export const linkUrl = (token: string) => `${appUrl()}/pagar/${token}`;

const newToken = () => randomBytes(16).toString("base64url");

async function attachCheckout(
  link: { id: string; title: string; amount: Prisma.Decimal; expiresAt: Date; token: string },
  payerEmail: string | null,
) {
  if (mpMode() !== "live") return link;
  try {
    const { preferenceId, checkoutUrl } = await createPreference({
      linkId: link.id,
      title: link.title,
      amount: toNumber(link.amount),
      payerEmail,
      returnUrl: linkUrl(link.token),
      notificationUrl: `${appUrl()}/api/mercadopago/webhook`,
      expiresAt: link.expiresAt,
    });
    return prisma.paymentLink.update({
      where: { id: link.id },
      data: { mpPreferenceId: preferenceId, checkoutUrl },
    });
  } catch (e) {
    await prisma.paymentLink.delete({ where: { id: link.id } });
    throw e;
  }
}

/** Qué se renovaría con un link: la última cuota del alumno, a precio de lista actual. */
export async function renewalSpec(gymId: string, memberId: string) {
  const latest = await prisma.membership.findFirst({
    where: { gymId, memberId, status: { not: "CANCELLED" } },
    orderBy: { endDate: "desc" },
    include: { plan: true, discipline: true, disciplines: true },
  });
  if (!latest) return { error: "El alumno nunca tuvo una cuota: renovale la primera desde recepción." };
  if (latest.groupId && toNumber(latest.price) === 0)
    return { error: "Es parte de un plan familiar: el link se genera desde la ficha del titular." };
  if (!latest.plan.active || !planIsAvailable(latest.plan))
    return { error: `El plan "${latest.plan.name}" ya no está a la venta. Renová con otro plan desde recepción.` };

  const groupMemberIds = latest.groupId
    ? (
        await prisma.membership.findMany({
          where: { groupId: latest.groupId, memberId: { not: memberId } },
          select: { memberId: true },
        })
      ).map((m) => m.memberId)
    : [];

  return {
    spec: {
      planId: latest.planId,
      disciplineId: latest.disciplineId,
      disciplineIds: latest.disciplines.map((d) => d.id),
      groupMemberIds,
      amount: toNumber(latest.plan.price),
      label: membershipLabel(latest) ?? latest.plan.name,
    },
  };
}

export async function createRenewalLink(gym: Gym, memberId: string, userId: string | null) {
  const member = await prisma.member.findFirst({ where: { id: memberId, gymId: gym.id } });
  if (!member) throw new Error("El alumno no existe.");
  const { spec, error } = await renewalSpec(gym.id, memberId);
  if (!spec) throw new Error(error);
  if (spec.amount <= 0) throw new Error("El plan no tiene precio cargado.");

  const link = await prisma.paymentLink.create({
    data: {
      token: newToken(),
      gymId: gym.id,
      memberId,
      kind: "RENEWAL",
      title: `Cuota ${spec.label}${spec.groupMemberIds.length ? ` (grupo de ${spec.groupMemberIds.length + 1})` : ""}`,
      amount: spec.amount,
      planId: spec.planId,
      disciplineId: spec.disciplineId,
      disciplineIds: spec.disciplineIds,
      groupMemberIds: spec.groupMemberIds,
      expiresAt: addDays(new Date(), LINK_DAYS),
      createdById: userId,
    },
  });
  return attachCheckout(link, recipientOf(member));
}

/**
 * Link de renovación para un aviso automático: reutiliza uno pendiente y
 * vigente del mismo plan y precio, así el alumno no recibe links distintos.
 */
export async function renewalLinkForReminder(gym: Gym, memberId: string) {
  if (mpMode() === "off") return null;
  const { spec } = await renewalSpec(gym.id, memberId);
  if (!spec || spec.amount <= 0) return null;
  const existing = await prisma.paymentLink.findFirst({
    where: {
      memberId,
      kind: "RENEWAL",
      status: "PENDING",
      planId: spec.planId,
      amount: spec.amount,
      expiresAt: { gt: addDays(new Date(), 2) },
    },
    orderBy: { createdAt: "desc" },
  });
  if (existing) return existing;
  try {
    return await createRenewalLink(gym, memberId, null);
  } catch {
    return null;
  }
}

export async function createDebtLink(
  gym: Gym,
  memberId: string,
  item: { membershipId: string | null; chargeId: string | null; due: number; label: string },
  userId: string | null,
) {
  const member = await prisma.member.findFirst({ where: { id: memberId, gymId: gym.id } });
  if (!member) throw new Error("El alumno no existe.");
  const link = await prisma.paymentLink.create({
    data: {
      token: newToken(),
      gymId: gym.id,
      memberId,
      kind: "DEBT",
      title: `Saldo ${item.label}`,
      amount: item.due,
      membershipId: item.membershipId,
      chargeId: item.chargeId,
      expiresAt: addDays(new Date(), LINK_DAYS),
      createdById: userId,
    },
  });
  return attachCheckout(link, recipientOf(member));
}

/**
 * Registra un pago online aprobado. Idempotente: la misma notificación (o la
 * vuelta del alumno a la página) nunca registra dos pagos.
 *
 * - RENEWAL: crea la cuota nueva (arranca al vencer la actual) con su pago.
 * - DEBT: registra el pago contra la cuota que debía.
 * Si algo impide aplicarlo (p. ej. el plan se dio de baja), el pago igual se
 * registra como pago suelto con una nota, para que la caja cuadre.
 */
export async function settleLink(linkId: string, opts: { externalId: string; amount: number }) {
  const already = await prisma.payment.findUnique({ where: { externalId: opts.externalId } });
  if (already) return { status: "already" as const };

  const link = await prisma.paymentLink.findUnique({ where: { id: linkId } });
  if (!link) return { status: "missing" as const };

  const claimed = await prisma.paymentLink.updateMany({
    where: { id: link.id, status: { in: ["PENDING", "CANCELLED"] } },
    data: { status: "PAID", paidAt: new Date(), mpPaymentId: opts.externalId },
  });

  if (claimed.count === 0) {
    // Ya estaba pagado. Si es la misma operación, no hay nada que hacer; si es
    // un segundo pago del mismo link, se registra igual para que no se pierda.
    const fresh = await prisma.paymentLink.findUnique({ where: { id: link.id } });
    if (fresh?.mpPaymentId === opts.externalId) return { status: "already" as const };
    try {
      const dup = await prisma.payment.create({
        data: {
          gymId: link.gymId,
          memberId: link.memberId,
          amount: opts.amount,
          method: "MERCADOPAGO",
          concept: `Pago online repetido — ${link.title} (revisar)`,
          externalId: opts.externalId,
        },
      });
      return { status: "duplicate" as const, paymentId: dup.id };
    } catch {
      return { status: "already" as const };
    }
  }

  let paymentId: string | null = null;
  let note: string | null = null;
  try {
    if (link.kind === "RENEWAL" && link.planId) {
      const res = await assignMembership({
        memberId: link.memberId,
        planId: link.planId,
        disciplineId: link.disciplineId,
        disciplineIds: link.disciplineIds,
        groupMemberIds: link.groupMemberIds,
        startDate: new Date(),
        amount: toNumber(link.amount),
        method: "MERCADOPAGO",
        registerPayment: true,
        paidAmount: opts.amount,
        userId: null,
        note: "Renovada con pago online",
        gymId: link.gymId,
      });
      if (res.payment) {
        await prisma.payment.update({
          where: { id: res.payment.id },
          data: { externalId: opts.externalId, concept: `${res.payment.concept} — pago online` },
        });
        paymentId = res.payment.id;
      }
    } else if (link.kind === "DEBT" && (link.membershipId || link.chargeId)) {
      const p = await prisma.payment.create({
        data: {
          gymId: link.gymId,
          memberId: link.memberId,
          membershipId: link.membershipId,
          chargeId: link.chargeId,
          amount: opts.amount,
          method: "MERCADOPAGO",
          concept: `${link.title} — pago online`,
          externalId: opts.externalId,
        },
      });
      paymentId = p.id;
    } else {
      throw new Error("El link no tiene qué aplicar.");
    }
  } catch (e) {
    note = `No se pudo aplicar automáticamente: ${e instanceof Error ? e.message : "error"}`;
    const p = await prisma.payment.create({
      data: {
        gymId: link.gymId,
        memberId: link.memberId,
        amount: opts.amount,
        method: "MERCADOPAGO",
        concept: `Pago online sin aplicar — ${link.title} (${formatMoney(opts.amount)})`,
        externalId: opts.externalId,
      },
    });
    paymentId = p.id;
  }

  await prisma.paymentLink.update({ where: { id: link.id }, data: { paymentId, note } });
  if (paymentId) await notifyPayment(paymentId).catch(() => null);
  return { status: "paid" as const, paymentId, note };
}
