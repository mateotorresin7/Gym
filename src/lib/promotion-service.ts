import "server-only";

import type { Prisma } from "@prisma/client";

import { prisma } from "./prisma";
import type { PromotionContext, PromotionRule } from "./promotions";
import { toDateInput } from "./utils";

export const promotionInclude = {
  plans: { select: { id: true } },
  members: { select: { id: true } },
} satisfies Prisma.PromotionInclude;

type PromotionRow = Prisma.PromotionGetPayload<{ include: typeof promotionInclude }>;

export function toRule(p: PromotionRow): PromotionRule {
  return {
    id: p.id,
    name: p.name,
    kind: p.kind,
    value: p.value == null ? null : Number(p.value),
    buyQty: p.buyQty,
    payQty: p.payQty,
    audience: p.audience,
    validFrom: p.validFrom ? toDateInput(p.validFrom) : null,
    validUntil: p.validUntil ? toDateInput(p.validUntil) : null,
    firstQuotaOnly: p.firstQuotaOnly,
    oncePerMember: p.oncePerMember,
    active: p.active,
    planIds: p.plans.map((x) => x.id),
    memberIds: p.members.map((x) => x.id),
  };
}

/** Promociones activas que no terminaron (las que se pueden ofrecer al cobrar). */
export async function offerablePromotions(gymId: string): Promise<PromotionRule[]> {
  const rows = await prisma.promotion.findMany({
    where: { gymId, active: true },
    include: promotionInclude,
    orderBy: { name: "asc" },
  });
  const today = toDateInput(new Date());
  return rows.map(toRule).filter((r) => !r.validUntil || r.validUntil >= today);
}

/**
 * Lo que las reglas necesitan saber del alumno. Sin memberId (alta), sólo se
 * conoce si llegó recomendado; el servidor lo vuelve a evaluar ya creado.
 */
export async function memberPromotionContext(
  gymId: string,
  memberId: string,
  rules: PromotionRule[],
): Promise<Omit<PromotionContext, "planId" | "planMaxMembers" | "groupSize">> {
  const [member, quotas] = await Promise.all([
    prisma.member.findFirst({
      where: { id: memberId, gymId },
      select: { referralSource: true },
    }),
    prisma.membership.findMany({
      where: { memberId, status: { not: "CANCELLED" } },
      select: { promotionId: true },
    }),
  ]);

  const availableReferrals: Record<string, string[]> = {};
  const referrerRules = rules.filter((r) => r.audience === "REFERRER");
  if (referrerRules.length) {
    // Referidos que ya se inscribieron (tienen al menos una cuota).
    const referrals = await prisma.member.findMany({
      where: {
        gymId,
        referredByMemberId: memberId,
        memberships: { some: { status: { not: "CANCELLED" } } },
      },
      select: { id: true, joinedAt: true },
      orderBy: { joinedAt: "asc" },
    });
    const used = await prisma.membership.findMany({
      where: {
        promotionId: { in: referrerRules.map((r) => r.id) },
        promotionReferralId: { in: referrals.map((r) => r.id) },
      },
      select: { promotionId: true, promotionReferralId: true },
    });
    for (const rule of referrerRules) {
      availableReferrals[rule.id] = referrals
        // Cuentan los que llegaron desde que empezó la promoción.
        .filter((r) => !rule.validFrom || toDateInput(r.joinedAt) >= rule.validFrom)
        .filter((r) => !used.some((u) => u.promotionId === rule.id && u.promotionReferralId === r.id))
        .map((r) => r.id);
    }
  }

  return {
    today: toDateInput(new Date()),
    memberId,
    referred: member?.referralSource === "MEMBER" || member?.referralSource === "STAFF",
    hasPriorQuota: quotas.length > 0,
    usedPromotionIds: [...new Set(quotas.map((q) => q.promotionId).filter((x): x is string => !!x))],
    availableReferrals,
  };
}
