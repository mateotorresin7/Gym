"use server";

import { revalidatePath } from "next/cache";

import { MANAGER_ROLES, requireUser, STAFF_ROLES } from "../auth";
import { getGym } from "../gym";
import { prisma } from "../prisma";
import { bool, date, done, fail, num, optStr, str, type ActionState } from "./types";

// --------------------------------------------------------- Grados (catálogo)

export async function saveRankAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();

  const id = str(form, "id");
  const disciplineId = str(form, "disciplineId");
  const name = str(form, "name");
  if (!disciplineId) return fail("Elegí la disciplina.");
  if (!name) return fail("El nombre del grado es obligatorio.");

  const data = {
    disciplineId,
    name,
    sortOrder: num(form, "sortOrder", 0),
    active: bool(form, "active"),
  };

  try {
    if (id) {
      await prisma.disciplineRank.update({ where: { id }, data });
    } else {
      await prisma.disciplineRank.create({ data: { ...data, gymId: gym.id } });
    }
  } catch {
    return fail("Ya existe un grado con ese nombre en esta disciplina.");
  }

  revalidatePath("/admin/graduaciones");
  return done(id ? "Grado actualizado." : "Grado creado.");
}

export async function toggleRankAction(form: FormData) {
  await requireUser(MANAGER_ROLES);
  const id = str(form, "id");
  const rank = await prisma.disciplineRank.findUnique({ where: { id } });
  if (!rank) return;
  await prisma.disciplineRank.update({ where: { id }, data: { active: !rank.active } });
  revalidatePath("/admin/graduaciones");
}

// ----------------------------------------------------------------- Graduar

/**
 * Registra una graduación. Lo decide el profesor (o el dueño/recepción en su
 * representación): el sistema sólo guarda la decisión, nunca la calcula.
 */
export async function registerGraduationAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const user = await requireUser(STAFF_ROLES);
  const gym = await getGym();

  const memberId = str(form, "memberId");
  const disciplineId = str(form, "disciplineId");
  const rankId = str(form, "rankId");
  if (!memberId) return fail("Elegí un alumno.");
  if (!disciplineId) return fail("Elegí la disciplina.");
  if (!rankId) return fail("Elegí el grado otorgado.");

  const [member, discipline, rank] = await Promise.all([
    prisma.member.findFirst({ where: { id: memberId, gymId: gym.id } }),
    prisma.discipline.findFirst({ where: { id: disciplineId, gymId: gym.id } }),
    prisma.disciplineRank.findFirst({ where: { id: rankId, gymId: gym.id, disciplineId } }),
  ]);
  if (!member) return fail("El alumno seleccionado no existe.");
  if (!discipline) return fail("La disciplina seleccionada no existe.");
  if (!rank) return fail("El grado seleccionado no corresponde a esa disciplina.");

  const stripes = num(form, "stripes", 0);

  await prisma.graduation.create({
    data: {
      gymId: gym.id,
      memberId,
      disciplineId,
      rankId,
      stripes: stripes > 0 ? stripes : null,
      grantedAt: date(form, "grantedAt") ?? new Date(),
      grantedById: user.id,
      notes: optStr(form, "notes"),
    },
  });

  revalidatePath("/admin/graduaciones");
  revalidatePath(`/admin/socios/${memberId}`);
  return done(`Graduación registrada: ${member.firstName} ${member.lastName} — ${rank.name}.`);
}

export async function deleteGraduationAction(form: FormData) {
  await requireUser(MANAGER_ROLES);
  const id = str(form, "id");
  const graduation = await prisma.graduation.findUnique({ where: { id } });
  if (!graduation) return;
  await prisma.graduation.delete({ where: { id } });
  revalidatePath("/admin/graduaciones");
  revalidatePath(`/admin/socios/${graduation.memberId}`);
}
