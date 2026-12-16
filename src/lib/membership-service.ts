import "server-only";

import { Prisma, type PaymentMethod, type Plan } from "@prisma/client";

import { getGym } from "./gym";
import { membershipEnd, membershipStart, planIsAvailable } from "./plans";
import { prisma } from "./prisma";
import { memberPromotionContext, promotionInclude, toRule } from "./promotion-service";
import { checkPromotion } from "./promotions";
import { addDays, formatDate } from "./utils";

/** Marca de las cuotas cargadas con `paidUntil`: permite corregirlas. */
const PAID_BEFORE_NOTE = "Ya venía paga del sistema anterior";

/**
 * Cuota que el alumno ya tenía paga antes de usar el sistema: se guarda con su
 * vencimiento, sin pago ni deuda. Si la última que tiene es otra de estas, la
 * reemplaza: así se corrige una fecha mal cargada.
 */
async function loadPaidMembership(
  gymId: string,
  memberId: string,
  plan: Plan,
  endDate: Date,
  disciplineId: string | null,
  disciplineIds: string[],
) {
  if (Math.abs(endDate.getTime() - Date.now()) > 2 * 365 * 86_400_000)
    throw new Error("Revisá el año del vencimiento.");

  const latest = await prisma.membership.findFirst({
    where: { memberId, gymId, status: { not: "CANCELLED" } },
    orderBy: { endDate: "desc" },
    include: { _count: { select: { payments: true } } },
  });
  const isPaidBefore =
    latest && latest.notes === PAID_BEFORE_NOTE && !latest.trackBalance && !latest._count.payments;
  if (latest && !isPaidBefore)
    throw new Error(
      `Ya tiene una cuota registrada en el sistema (vence el ${formatDate(latest.endDate)}). Esta opción es sólo para la que traía de antes.`,
    );

  const data = {
    planId: plan.id,
    disciplineId,
    startDate: membershipStart(plan, endDate),
    endDate,
    price: plan.price,
    trackBalance: false,
    notes: PAID_BEFORE_NOTE,
  };
  const ids = disciplineIds.map((id) => ({ id }));
  return latest
    ? prisma.membership.update({ where: { id: latest.id }, data: { ...data, disciplines: { set: ids } } })
    : prisma.membership.create({ data: { ...data, gymId, memberId, disciplines: { connect: ids } } });
}

/** Valida las disciplinas elegidas para un plan según su tipo. */
export async function resolveDisciplines(
  db: Prisma.TransactionClient,
  gymId: string,
  plan: Plan & { disciplines: { id: string }[] },
  input: { disciplineId?: string | null; disciplineIds?: string[] },
): Promise<{ disciplineId: string | null; disciplineIds: string[] }> {
  if (plan.kind === "FREE_PASS") return { disciplineId: null, disciplineIds: [] };

  // Disciplinas válidas: las del plan o, si no tiene, todas las activas.
  const allowedIds = plan.disciplines.length
    ? plan.disciplines.map((d) => d.id)
    : (
        await db.discipline.findMany({ where: { gymId, active: true }, select: { id: true } })
      ).map((d) => d.id);

  if (plan.kind === "SINGLE_DISCIPLINE") {
    if (!input.disciplineId) throw new Error("Este plan requiere elegir una disciplina.");
    if (!allowedIds.includes(input.disciplineId))
      throw new Error("La disciplina elegida no está incluida en este plan.");
    return { disciplineId: input.disciplineId, disciplineIds: [] };
  }

  const count = plan.disciplineCount ?? 2;
  const disciplineIds = [...new Set(input.disciplineIds ?? [])];
  if (disciplineIds.length !== count) throw new Error(`Este plan requiere elegir ${count} disciplinas.`);
  if (disciplineIds.some((id) => !allowedIds.includes(id)))
    throw new Error("Alguna de las disciplinas elegidas no está incluida en este plan.");
  return { disciplineId: null, disciplineIds };
}

/**
 * Crea una membresía y (opcionalmente) su pago.
 * Si la cuota vigente todavía no venció, la nueva arranca al día siguiente
 * del vencimiento para no regalar ni cobrar días de más.
 *
 * Plan familiar: se crea una cuota por integrante con la misma vigencia que
 * la del titular y un mismo groupId. El precio y el pago quedan en el titular.
 */
export async function assignMembership(input: {
  memberId: string;
  planId: string;
  disciplineId?: string | null;
  disciplineIds?: string[];
  groupMemberIds?: string[];
  startDate: Date;
  amount: number;
  method: PaymentMethod;
  registerPayment: boolean;
  /** Cuánto se cobra ahora. Vacío = el total; menos = queda deuda. */
  paidAmount?: number | null;
  userId: string | null;
  note?: string | null;
  discountAmount?: number | null;
  /** Alternativa a discountAmount: porcentaje del precio (100 = gratis). */
  discountPercent?: number | null;
  discountReason?: string | null;
  /** Ya venía paga de antes: vence en esta fecha, sin pago, deuda ni promoción. */
  paidUntil?: Date | null;
  /** Promoción del catálogo: se valida acá y define el descuento. */
  promotionId?: string | null;
  /** Para usos sin sesión (webhook de pago); si falta, el del request. */
  gymId?: string;
}) {
  const gym = input.gymId ? { id: input.gymId } : await getGym();
  const plan = await prisma.plan.findFirst({
    where: { id: input.planId, gymId: gym.id },
    include: { disciplines: { select: { id: true } } },
  });
  if (!plan) throw new Error("El plan seleccionado no existe.");
  if (!planIsAvailable(plan))
    throw new Error("Ese plan no está disponible para la venta en esta fecha.");

  const { disciplineId, disciplineIds } = await resolveDisciplines(prisma, gym.id, plan, input);

  const groupIds = [...new Set(input.groupMemberIds ?? [])].filter((id) => id !== input.memberId);
  if (input.paidUntil) {
    if (groupIds.length)
      throw new Error("Cargá la cuota de cada integrante del grupo desde su propia ficha.");
    const membership = await loadPaidMembership(
      gym.id, input.memberId, plan, input.paidUntil, disciplineId, disciplineIds,
    );
    return { membership, payment: null, plan, groupSize: 1 };
  }
  if (groupIds.length > plan.maxMembers - 1)
    throw new Error(`Este plan cubre hasta ${plan.maxMembers} personas.`);
  if (groupIds.length) {
    const found = await prisma.member.count({
      where: { id: { in: groupIds }, gymId: gym.id },
    });
    if (found !== groupIds.length) throw new Error("Algún integrante del grupo no existe.");
  }

  const current = await prisma.membership.findFirst({
    where: {
      memberId: input.memberId,
      status: "ACTIVE",
      endDate: { gt: new Date() },
    },
    orderBy: { endDate: "desc" },
  });

  const start =
    current && current.endDate > input.startDate ? addDays(current.endDate, 1) : input.startDate;
  const end = membershipEnd(plan, start);
  const listPrice = input.amount > 0 ? input.amount : Number(plan.price);
  const manualDiscount = input.discountPercent
    ? Math.round(listPrice * Math.min(input.discountPercent, 100)) / 100
    : (input.discountAmount ?? 0);
  let discountAmount = manualDiscount > 0 ? Math.min(manualDiscount, listPrice) : null;
  let discountReason = discountAmount ? (input.discountReason ?? null) : null;
  let promotionId: string | null = null;
  let promotionReferralId: string | null = null;

  if (input.promotionId) {
    if (discountAmount) throw new Error("Elegí una promoción o un descuento manual, no los dos.");
    const row = await prisma.promotion.findFirst({
      where: { id: input.promotionId, gymId: gym.id },
      include: promotionInclude,
    });
    if (!row) throw new Error("La promoción elegida no existe.");
    const rule = toRule(row);
    const base = await memberPromotionContext(gym.id, input.memberId, [rule]);
    const check = checkPromotion(
      rule,
      {
        ...base,
        planId: plan.id,
        planMaxMembers: plan.maxMembers,
        groupSize: 1 + groupIds.length,
      },
      listPrice,
    );
    if (!check.ok) throw new Error(`No se puede aplicar «${rule.name}»: ${check.reason}`);
    discountAmount = check.discount;
    discountReason = `Promoción ${check.label}`;
    promotionId = rule.id;
    promotionReferralId = check.referralId;
  }

  const price = Math.max(listPrice - (discountAmount ?? 0), 0);
  const groupId = groupIds.length ? `grp_${input.memberId}_${start.getTime()}` : null;

  // Un integrante con una cuota propia que sigue vigente después del inicio
  // del grupo quedaría con dos cuotas superpuestas: se avisa en vez de pisarla.
  if (groupIds.length) {
    const overlapping = await prisma.membership.findFirst({
      where: {
        memberId: { in: groupIds },
        status: "ACTIVE",
        endDate: { gt: start },
      },
      include: { member: { select: { firstName: true, lastName: true } } },
    });
    if (overlapping)
      throw new Error(
        `${overlapping.member.firstName} ${overlapping.member.lastName} tiene una cuota vigente hasta el ${formatDate(overlapping.endDate)}. Sumalo al grupo cuando venza.`,
      );
  }

  const createQuotas = () =>
    prisma.$transaction(async (tx) => {
      const everyone = [input.memberId, ...groupIds];
      await tx.membership.updateMany({
        where: { memberId: { in: everyone }, status: "ACTIVE" },
        data: { status: "EXPIRED" },
      });

      const membership = await tx.membership.create({
        data: {
          gymId: gym.id,
          memberId: input.memberId,
          planId: plan.id,
          disciplineId,
          disciplines: { connect: disciplineIds.map((id) => ({ id })) },
          startDate: start,
          endDate: end,
          price,
          discountAmount,
          discountReason,
          promotionId,
          promotionReferralId,
          status: "ACTIVE",
          notes: input.note ?? null,
          groupId,
        },
      });

      for (const memberId of groupIds) {
        await tx.membership.create({
          data: {
            gymId: gym.id,
            memberId,
            planId: plan.id,
            disciplineId,
            disciplines: { connect: disciplineIds.map((id) => ({ id })) },
            startDate: start,
            endDate: end,
            price: 0,
            status: "ACTIVE",
            notes: "Incluido en el plan familiar del titular",
            groupId,
          },
        });
      }

      const paid = input.registerPayment
        ? Math.min(
            input.paidAmount != null && input.paidAmount >= 0 ? input.paidAmount : price,
            price,
          )
        : 0;
      let payment = null;
      if (paid > 0) {
        payment = await tx.payment.create({
          data: {
            gymId: gym.id,
            memberId: input.memberId,
            membershipId: membership.id,
            amount: paid,
            method: input.method,
            concept: groupIds.length
              ? `Cuota ${plan.name} (grupo de ${everyone.length})`
              : `Cuota ${plan.name}`,
            createdById: input.userId,
          },
        });
      }

      return { membership, payment, plan, groupSize: everyone.length };
    });

  try {
    return await createQuotas();
  } catch (e) {
    // Dos cobros a la vez con el mismo referido: la base rechaza el segundo.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002" && promotionId)
      throw new Error("Ese referido ya se usó para esta promoción.");
    throw e;
  }
}
