"use server";

import { revalidatePath } from "next/cache";
import type { PromotionAudience, PromotionKind } from "@prisma/client";

import { MANAGER_ROLES, requireUser } from "../auth";
import { getGym } from "../gym";
import { prisma } from "../prisma";
import { PROMOTION_AUDIENCE_LABEL, PROMOTION_KIND_LABEL } from "../promotions";
import { bool, date, done, fail, num, optStr, str, type ActionState } from "./types";

function revalidate() {
  revalidatePath("/admin/promociones");
  revalidatePath("/admin/socios", "layout");
}

export async function savePromotionAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const id = optStr(form, "id");

  const name = str(form, "name");
  const kind = str(form, "kind") as PromotionKind;
  let audience = str(form, "audience") as PromotionAudience;
  if (!name) return fail("Poné un nombre a la promoción.");
  if (!(kind in PROMOTION_KIND_LABEL)) return fail("Elegí el tipo de descuento.");
  if (!(audience in PROMOTION_AUDIENCE_LABEL)) return fail("Elegí a quién aplica.");

  const value = num(form, "value");
  const buyQty = Math.trunc(num(form, "buyQty"));
  const payQty = Math.trunc(num(form, "payQty"));
  if (kind === "PERCENT" && !(value > 0 && value <= 100))
    return fail("El porcentaje tiene que estar entre 1 y 100.");
  if (kind === "FIXED" && !(value > 0)) return fail("Cargá el importe del descuento.");
  if (kind === "BUY_X_PAY_Y") {
    if (!(buyQty >= 2 && payQty >= 1 && payQty < buyQty))
      return fail("En «lleva X, paga Y», X tiene que ser mayor que Y (por ejemplo 3x2).");
    // Sólo tiene sentido en grupos.
    audience = "FAMILY";
  }

  const validFrom = date(form, "validFrom");
  const validUntil = date(form, "validUntil");
  if (validFrom && validUntil && validUntil < validFrom)
    return fail("La fecha de fin es anterior a la de inicio.");

  const planIds = [...new Set(form.getAll("planIds").map(String))];
  const memberIds = audience === "SELECTED" ? [...new Set(form.getAll("memberIds").map(String))] : [];
  if (audience === "SELECTED" && memberIds.length === 0)
    return fail("Elegí al menos un alumno para la promoción.");

  const [plans, members] = await Promise.all([
    prisma.plan.count({ where: { id: { in: planIds }, gymId: gym.id } }),
    prisma.member.count({ where: { id: { in: memberIds }, gymId: gym.id } }),
  ]);
  if (plans !== planIds.length) return fail("Algún plan elegido no existe.");
  if (members !== memberIds.length) return fail("Algún alumno elegido no existe.");

  const duplicated = await prisma.promotion.findFirst({
    where: { gymId: gym.id, name, ...(id ? { NOT: { id } } : {}) },
  });
  if (duplicated) return fail("Ya hay una promoción con ese nombre.");

  const data = {
    name,
    description: optStr(form, "description"),
    kind,
    value: kind === "BUY_X_PAY_Y" ? null : value,
    buyQty: kind === "BUY_X_PAY_Y" ? buyQty : null,
    payQty: kind === "BUY_X_PAY_Y" ? payQty : null,
    audience,
    validFrom,
    validUntil,
    firstQuotaOnly: bool(form, "firstQuotaOnly"),
    oncePerMember: bool(form, "oncePerMember"),
    active: bool(form, "active"),
  };

  if (id) {
    const exists = await prisma.promotion.count({ where: { id, gymId: gym.id } });
    if (!exists) return fail("La promoción no existe.");
    await prisma.promotion.update({
      where: { id },
      data: {
        ...data,
        plans: { set: planIds.map((x) => ({ id: x })) },
        members: { set: memberIds.map((x) => ({ id: x })) },
      },
    });
  } else {
    await prisma.promotion.create({
      data: {
        ...data,
        gymId: gym.id,
        plans: { connect: planIds.map((x) => ({ id: x })) },
        members: { connect: memberIds.map((x) => ({ id: x })) },
      },
    });
  }

  revalidate();
  return done(id ? "Promoción guardada." : "Promoción creada.");
}

export async function togglePromotionAction(form: FormData) {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const promo = await prisma.promotion.findFirst({ where: { id: str(form, "id"), gymId: gym.id } });
  if (!promo) return;
  await prisma.promotion.update({ where: { id: promo.id }, data: { active: !promo.active } });
  revalidate();
}

/** Sólo las que nunca se usaron: las usadas quedan para el historial (se desactivan). */
export async function deletePromotionAction(form: FormData) {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const id = str(form, "id");
  const used = await prisma.membership.count({ where: { promotionId: id } });
  if (used) return;
  await prisma.promotion.deleteMany({ where: { id, gymId: gym.id } });
  revalidate();
}
