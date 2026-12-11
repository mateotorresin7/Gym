"use server";

import { revalidatePath } from "next/cache";

import { MANAGER_ROLES, requireUser, STAFF_ROLES } from "../auth";
import { getGym } from "../gym";
import { prisma } from "../prisma";
import { addDays } from "../utils";
import { bool, date, done, fail, num, optStr, str, type ActionState } from "./types";

export async function saveClassAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();

  const id = str(form, "id");
  const name = str(form, "name");
  if (!name) return fail("El nombre de la clase es obligatorio.");

  const disciplineId = str(form, "disciplineId");
  if (!disciplineId) return fail("Elegí la disciplina de la clase.");

  const data = {
    name,
    disciplineId,
    description: optStr(form, "description"),
    durationMin: num(form, "durationMin", 60),
    capacity: num(form, "capacity", 20),
    room: optStr(form, "room"),
    level: optStr(form, "level"),
    imageUrl: optStr(form, "imageUrl"),
    color: str(form, "color") || "#e11d48",
    trainerId: optStr(form, "trainerId"),
    active: bool(form, "active"),
  };

  try {
    if (id) {
      await prisma.gymClass.update({ where: { id }, data });
    } else {
      await prisma.gymClass.create({ data: { ...data, gymId: gym.id } });
    }
  } catch {
    return fail("Ya existe una clase con ese nombre.");
  }

  revalidatePath("/admin/clases");
  revalidatePath("/clases");
  return done(id ? "Clase actualizada." : "Clase creada.");
}

export async function toggleClassAction(form: FormData) {
  await requireUser(MANAGER_ROLES);
  const id = str(form, "id");
  const gymClass = await prisma.gymClass.findUnique({ where: { id } });
  if (!gymClass) return;
  await prisma.gymClass.update({
    where: { id },
    data: { active: !gymClass.active },
  });
  revalidatePath("/admin/clases");
  revalidatePath("/clases");
}

/**
 * Genera los turnos de una clase repitiéndola en los días de la semana
 * elegidos durante N semanas. Los turnos que ya existan se ignoran.
 */
export async function generateSessionsAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();

  const classId = str(form, "classId");
  const gymClass = await prisma.gymClass.findFirst({
    where: { id: classId, gymId: gym.id },
  });
  if (!gymClass) return fail("Elegí una clase.");

  const weekdays = form
    .getAll("weekdays")
    .map((d) => Number(d))
    .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
  if (weekdays.length === 0) return fail("Elegí al menos un día de la semana.");

  const time = str(form, "time"); // HH:MM
  if (!/^\d{2}:\d{2}$/.test(time)) return fail("Indicá el horario (HH:MM).");

  const weeks = Math.min(Math.max(num(form, "weeks", 4), 1), 26);
  const from = date(form, "startDate") ?? new Date();
  const capacity = num(form, "capacity", gymClass.capacity) || gymClass.capacity;
  const trainerId = optStr(form, "trainerId") ?? gymClass.trainerId;

  const [hh, mm] = time.split(":").map(Number);
  const start = new Date(from);
  start.setHours(0, 0, 0, 0);

  const rows: {
    gymId: string;
    classId: string;
    startsAt: Date;
    endsAt: Date;
    capacity: number;
    trainerId: string | null;
  }[] = [];

  for (let day = 0; day < weeks * 7; day++) {
    const current = addDays(start, day);
    if (!weekdays.includes(current.getDay())) continue;
    const startsAt = new Date(current);
    startsAt.setHours(hh, mm, 0, 0);
    if (startsAt < new Date()) continue;
    rows.push({
      gymId: gym.id,
      classId: gymClass.id,
      startsAt,
      endsAt: new Date(startsAt.getTime() + gymClass.durationMin * 60_000),
      capacity,
      trainerId: trainerId ?? null,
    });
  }

  if (rows.length === 0) return fail("No se generó ningún turno futuro con esos datos.");

  const result = await prisma.classSession.createMany({
    data: rows,
    skipDuplicates: true,
  });

  revalidatePath("/admin/turnos");
  revalidatePath("/clases");
  return done(`${result.count} turno(s) generados.`);
}

export async function cancelSessionAction(form: FormData) {
  await requireUser(STAFF_ROLES);
  const id = str(form, "id");
  const session = await prisma.classSession.findUnique({ where: { id } });
  if (!session) return;

  const cancelling = session.status === "SCHEDULED";
  await prisma.classSession.update({
    where: { id },
    data: { status: cancelling ? "CANCELLED" : "SCHEDULED" },
  });
  if (cancelling) {
    await prisma.booking.updateMany({
      where: { sessionId: id, status: "BOOKED" },
      data: { status: "CANCELLED" },
    });
  }

  revalidatePath("/admin/turnos");
  revalidatePath("/clases");
}

export async function deleteSessionAction(form: FormData) {
  await requireUser(MANAGER_ROLES);
  const id = str(form, "id");
  await prisma.classSession.delete({ where: { id } });
  revalidatePath("/admin/turnos");
  revalidatePath("/clases");
}

export async function createSessionAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  await requireUser(STAFF_ROLES);
  const gym = await getGym();

  const classId = str(form, "classId");
  const gymClass = await prisma.gymClass.findFirst({
    where: { id: classId, gymId: gym.id },
  });
  if (!gymClass) return fail("Elegí una clase.");

  const day = str(form, "date");
  const time = str(form, "time");
  if (!day || !time) return fail("Indicá fecha y horario.");

  const startsAt = new Date(`${day}T${time}:00`);
  if (Number.isNaN(startsAt.getTime())) return fail("Fecha u horario inválidos.");

  try {
    await prisma.classSession.create({
      data: {
        gymId: gym.id,
        classId: gymClass.id,
        startsAt,
        endsAt: new Date(startsAt.getTime() + gymClass.durationMin * 60_000),
        capacity: num(form, "capacity", gymClass.capacity) || gymClass.capacity,
        trainerId: optStr(form, "trainerId") ?? gymClass.trainerId,
      },
    });
  } catch {
    return fail("Ya existe un turno de esa clase en ese horario.");
  }

  revalidatePath("/admin/turnos");
  revalidatePath("/clases");
  return done("Turno creado.");
}
