"use server";

import { revalidatePath } from "next/cache";

import { MANAGER_ROLES, requireUser } from "../auth";
import { getGym } from "../gym";
import { prisma } from "../prisma";
import { bool, done, fail, num, optStr, str, type ActionState } from "./types";

export async function saveDisciplineAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();

  const id = str(form, "id");
  const name = str(form, "name");
  if (!name) return fail("El nombre de la disciplina es obligatorio.");

  const data = {
    name,
    color: optStr(form, "color") ?? "#e11d48",
    active: bool(form, "active"),
    sortOrder: num(form, "sortOrder", 0),
  };

  try {
    if (id) {
      await prisma.discipline.update({ where: { id }, data });
    } else {
      await prisma.discipline.create({ data: { ...data, gymId: gym.id } });
    }
  } catch {
    return fail("Ya existe una disciplina con ese nombre.");
  }

  revalidatePath("/admin/disciplinas");
  revalidatePath("/admin/planes");
  revalidatePath("/admin/clases");
  revalidatePath("/");
  return done(id ? "Disciplina actualizada." : "Disciplina creada.");
}

/** Desactivar en vez de borrar: no rompe clases, membresías ni historial ya cargados. */
export async function toggleDisciplineAction(form: FormData) {
  await requireUser(MANAGER_ROLES);
  const id = str(form, "id");
  const discipline = await prisma.discipline.findUnique({ where: { id } });
  if (!discipline) return;
  await prisma.discipline.update({ where: { id }, data: { active: !discipline.active } });
  revalidatePath("/admin/disciplinas");
  revalidatePath("/");
}
