/**
 * Reglas de las promociones. Sin dependencias del servidor: el formulario de
 * cobro las usa para sugerir y el servidor las vuelve a evaluar al guardar,
 * así una promoción nunca se aplica si no corresponde.
 */

export type PromotionKindValue = "PERCENT" | "FIXED" | "BUY_X_PAY_Y";
export type PromotionAudienceValue = "ALL" | "REFERRED" | "REFERRER" | "FAMILY" | "SELECTED";

export const PROMOTION_KIND_LABEL: Record<PromotionKindValue, string> = {
  PERCENT: "Porcentaje",
  FIXED: "Importe fijo",
  BUY_X_PAY_Y: "Grupo: lleva X, paga Y",
};

export const PROMOTION_AUDIENCE_LABEL: Record<PromotionAudienceValue, string> = {
  ALL: "Todos los alumnos",
  REFERRED: "Alumnos que llegaron recomendados",
  REFERRER: "Alumnos que trajeron a alguien (un uso por referido)",
  FAMILY: "Planes familiares / grupos",
  SELECTED: "Alumnos puntuales",
};

/** Datos de la promoción que necesitan las reglas (serializable). */
export type PromotionRule = {
  id: string;
  name: string;
  kind: PromotionKindValue;
  value: number | null;
  buyQty: number | null;
  payQty: number | null;
  audience: PromotionAudienceValue;
  /** YYYY-MM-DD inclusive, o null. */
  validFrom: string | null;
  validUntil: string | null;
  firstQuotaOnly: boolean;
  oncePerMember: boolean;
  active: boolean;
  /** Vacío = todos los planes. */
  planIds: string[];
  /** Sólo para SELECTED. */
  memberIds: string[];
};

/** Lo que se sabe del alumno y de la cuota al cobrar. */
export type PromotionContext = {
  /** YYYY-MM-DD (hoy, en la zona de la academia). */
  today: string;
  planId: string;
  planMaxMembers: number;
  /** Titular + integrantes del grupo. */
  groupSize: number;
  /** null en un alta (todavía no existe). */
  memberId: string | null;
  /** Llegó recomendado por un alumno o alguien del equipo. */
  referred: boolean;
  /** Ya tuvo alguna cuota antes. */
  hasPriorQuota: boolean;
  /** Promociones que ya usó en cuotas anteriores. */
  usedPromotionIds: string[];
  /** Por promoción REFERRER: referidos todavía sin usar. */
  availableReferrals: Record<string, string[]>;
};

export type PromotionCheck =
  | { ok: true; discount: number; referralId: string | null; label: string }
  | { ok: false; reason: string };

const round2 = (n: number) => Math.round(n * 100) / 100;

/** "50 %", "$ 5.000", "3x2". */
export function promotionBenefit(p: Pick<PromotionRule, "kind" | "value" | "buyQty" | "payQty">): string {
  if (p.kind === "PERCENT") return `${(p.value ?? 0).toLocaleString("es-AR")} %`;
  if (p.kind === "FIXED") return `$ ${(p.value ?? 0).toLocaleString("es-AR")}`;
  return `${p.buyQty ?? 0}x${p.payQty ?? 0}`;
}

/** Vigencia de la promoción según la fecha (para listados). */
export function promotionPhase(
  p: Pick<PromotionRule, "active" | "validFrom" | "validUntil">,
  today: string,
): "INACTIVE" | "SCHEDULED" | "ENDED" | "CURRENT" {
  if (!p.active) return "INACTIVE";
  if (p.validFrom && today < p.validFrom) return "SCHEDULED";
  if (p.validUntil && today > p.validUntil) return "ENDED";
  return "CURRENT";
}

/** Descuento que corresponde sobre un precio, sin mirar a quién (ya validado). */
export function promotionDiscount(p: PromotionRule, price: number): number {
  if (price <= 0) return 0;
  if (p.kind === "PERCENT") return round2(Math.min(price, (price * (p.value ?? 0)) / 100));
  if (p.kind === "FIXED") return round2(Math.min(price, p.value ?? 0));
  const buy = p.buyQty ?? 0;
  const pay = p.payQty ?? 0;
  if (buy <= 0 || pay < 0 || pay >= buy) return 0;
  return round2(price * (1 - pay / buy));
}

/** Evalúa si la promoción aplica a esta cuota y cuánto descuenta. */
export function checkPromotion(p: PromotionRule, ctx: PromotionContext, price: number): PromotionCheck {
  const phase = promotionPhase(p, ctx.today);
  if (phase === "INACTIVE") return { ok: false, reason: "La promoción está desactivada." };
  if (phase === "SCHEDULED") return { ok: false, reason: `La promoción empieza el ${fmt(p.validFrom!)}.` };
  if (phase === "ENDED") return { ok: false, reason: `La promoción terminó el ${fmt(p.validUntil!)}.` };

  if (p.planIds.length && !p.planIds.includes(ctx.planId))
    return { ok: false, reason: "La promoción no aplica a este plan." };
  if (p.firstQuotaOnly && ctx.hasPriorQuota)
    return { ok: false, reason: "La promoción es sólo para la primera cuota." };
  if (p.oncePerMember && ctx.usedPromotionIds.includes(p.id))
    return { ok: false, reason: "El alumno ya usó esta promoción." };

  let referralId: string | null = null;
  switch (p.audience) {
    case "REFERRED":
      if (!ctx.referred) return { ok: false, reason: "Es para alumnos que llegaron recomendados." };
      break;
    case "REFERRER": {
      const available = ctx.availableReferrals[p.id] ?? [];
      if (!available.length)
        return { ok: false, reason: "El alumno no tiene referidos nuevos para usar en esta promoción." };
      referralId = available[0];
      break;
    }
    case "FAMILY":
      if (ctx.planMaxMembers < 2 || ctx.groupSize < 2)
        return { ok: false, reason: "Es para planes familiares con al menos dos integrantes." };
      break;
    case "SELECTED":
      if (!ctx.memberId || !p.memberIds.includes(ctx.memberId))
        return { ok: false, reason: "La promoción es para otros alumnos." };
      break;
  }

  if (p.kind === "BUY_X_PAY_Y" && ctx.groupSize < (p.buyQty ?? 0))
    return { ok: false, reason: `El grupo tiene que ser de ${p.buyQty} personas o más.` };

  const discount = promotionDiscount(p, price);
  if (discount <= 0) return { ok: false, reason: "La promoción no descuenta nada sobre este precio." };
  return { ok: true, discount, referralId, label: `${p.name} (${promotionBenefit(p)})` };
}

function fmt(ymd: string) {
  const [y, m, d] = ymd.split("-");
  return `${d}/${m}/${y}`;
}
