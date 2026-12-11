"use server";

import { revalidatePath } from "next/cache";
import type { Role } from "@prisma/client";

import type { PlanKind } from "@prisma/client";

import { hashPassword, MANAGER_ROLES, requireUser } from "../auth";
import { getGym } from "../gym";
import { prisma } from "../prisma";
import { bool, date, done, fail, num, optStr, str, type ActionState } from "./types";

// ------------------------------------------------------------------ Planes

export async function savePlanAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();

  const id = str(form, "id");
  const name = str(form, "name");
  if (!name) return fail("El nombre del plan es obligatorio.");

  const price = num(form, "price");
  if (price < 0) return fail("El precio no puede ser negativo.");

  const weeklyQuota = num(form, "weeklyQuota", 0);
  const kindRaw = str(form, "kind");
  const kind: PlanKind = (["FREE_PASS", "SINGLE_DISCIPLINE", "MULTI_DISCIPLINE"] as const).includes(
    kindRaw as PlanKind,
  )
    ? (kindRaw as PlanKind)
    : "SINGLE_DISCIPLINE";

  // Duración: preset en meses (1, 6, 12), meses personalizados o días.
  const preset = str(form, "durationPreset") || "1";
  let durationMonths: number | null = null;
  let durationDays = 30;
  if (preset === "days") {
    durationDays = Math.round(num(form, "durationDays", 30));
    if (durationDays < 1) return fail("La duración tiene que ser de al menos 1 día.");
  } else {
    durationMonths = preset === "months" ? Math.round(num(form, "durationMonths", 1)) : Number(preset);
    if (!Number.isFinite(durationMonths) || durationMonths < 1)
      return fail("La duración tiene que ser de al menos 1 mes.");
    durationDays = durationMonths * 30; // referencia; el vencimiento usa los meses
  }

  const disciplineIds = [...new Set(form.getAll("disciplineIds").map(String))];
  const validDisciplines = await prisma.discipline.count({
    where: { id: { in: disciplineIds }, gymId: gym.id },
  });
  if (validDisciplines !== disciplineIds.length) return fail("Alguna disciplina no existe.");

  let disciplineCount: number | null = null;
  if (kind === "MULTI_DISCIPLINE") {
    disciplineCount = Math.round(num(form, "disciplineCount", 2));
    if (disciplineCount < 2) return fail("Un plan de varias modalidades incluye al menos 2.");
    const available = disciplineIds.length
      ? disciplineIds.length
      : await prisma.discipline.count({ where: { gymId: gym.id, active: true } });
    if (disciplineCount > available)
      return fail(`El plan pide elegir ${disciplineCount} disciplinas pero sólo hay ${available} para elegir.`);
  }

  const maxMembers = Math.max(1, Math.round(num(form, "maxMembers", 1)));
  const availableFrom = date(form, "availableFrom");
  const availableUntil = date(form, "availableUntil");
  if (availableFrom && availableUntil && availableUntil < availableFrom)
    return fail("La fecha \"hasta\" es anterior a la fecha \"desde\".");

  const data = {
    name,
    description: optStr(form, "description"),
    kind,
    price,
    durationDays,
    durationMonths,
    weeklyQuota: weeklyQuota > 0 ? weeklyQuota : null,
    disciplineCount,
    maxMembers,
    availableFrom,
    availableUntil,
    conditions: optStr(form, "conditions"),
    featured: bool(form, "featured"),
    active: bool(form, "active"),
    sortOrder: num(form, "sortOrder", 0),
  };
  const disciplines = disciplineIds.map((id) => ({ id }));

  try {
    if (id) {
      const exists = await prisma.plan.count({ where: { id, gymId: gym.id } });
      if (!exists) return fail("El plan no existe.");
      await prisma.plan.update({ where: { id }, data: { ...data, disciplines: { set: disciplines } } });
    } else {
      await prisma.plan.create({
        data: { ...data, gymId: gym.id, disciplines: { connect: disciplines } },
      });
    }
  } catch {
    return fail("Ya existe un plan con ese nombre.");
  }

  revalidatePath("/admin/planes");
  revalidatePath("/");
  return done(id ? "Plan actualizado." : "Plan creado.");
}

export async function togglePlanAction(form: FormData) {
  await requireUser(MANAGER_ROLES);
  const id = str(form, "id");
  const plan = await prisma.plan.findUnique({ where: { id } });
  if (!plan) return;
  await prisma.plan.update({ where: { id }, data: { active: !plan.active } });
  revalidatePath("/admin/planes");
  revalidatePath("/");
}

/** Borra un plan que nunca se vendió; si tiene cuotas, sólo se puede desactivar. */
export async function deletePlanAction(form: FormData) {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const id = str(form, "id");
  const used = await prisma.membership.count({ where: { planId: id } });
  if (used > 0) return;
  await prisma.plan.deleteMany({ where: { id, gymId: gym.id } });
  revalidatePath("/admin/planes");
  revalidatePath("/");
}

// ------------------------------------------------------------------ Equipo

export async function saveUserAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const current = await requireUser(["OWNER"]);
  const gym = await getGym();

  const id = str(form, "id");
  const name = str(form, "name");
  const email = str(form, "email").toLowerCase();
  const password = str(form, "password");
  const role = (str(form, "role") || "ADMIN") as Role;

  if (!name) return fail("El nombre es obligatorio.");
  if (!email.includes("@")) return fail("Email inválido.");
  if (!id && password.length < 8)
    return fail("La contraseña debe tener al menos 8 caracteres.");

  const data = {
    name,
    email,
    role,
    phone: optStr(form, "phone"),
    bio: optStr(form, "bio"),
    avatarUrl: optStr(form, "avatarUrl"),
    active: bool(form, "active"),
  };

  try {
    if (id) {
      await prisma.user.update({
        where: { id },
        data: {
          ...data,
          ...(password.length >= 8
            ? { passwordHash: await hashPassword(password) }
            : {}),
        },
      });
    } else {
      await prisma.user.create({
        data: {
          ...data,
          gymId: gym.id,
          passwordHash: await hashPassword(password),
        },
      });
    }
  } catch {
    return fail("Ya existe un usuario con ese email.");
  }

  void current;
  revalidatePath("/admin/equipo");
  return done(id ? "Usuario actualizado." : "Usuario creado.");
}

export async function toggleUserAction(form: FormData) {
  const current = await requireUser(["OWNER"]);
  const id = str(form, "id");
  if (id === current.id) return; // no desactivarse a uno mismo

  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) return;
  await prisma.user.update({ where: { id }, data: { active: !user.active } });
  revalidatePath("/admin/equipo");
}

// ------------------------------------------------------------------ Gimnasio

export async function saveGymAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  await requireUser(["OWNER"]);
  const gym = await getGym();

  const name = str(form, "name");
  if (!name) return fail("El nombre del gimnasio es obligatorio.");

  await prisma.gym.update({
    where: { id: gym.id },
    data: {
      name,
      tagline: optStr(form, "tagline"),
      address: optStr(form, "address"),
      phone: optStr(form, "phone"),
      email: optStr(form, "email"),
      instagram: optStr(form, "instagram"),
      whatsapp: optStr(form, "whatsapp"),
      logoUrl: optStr(form, "logoUrl"),
      heroUrl: optStr(form, "heroUrl"),
      allowOverdueCheckIn: bool(form, "allowOverdueCheckIn"),
    },
  });

  revalidatePath("/", "layout");
  return done("Datos del gimnasio actualizados.");
}
