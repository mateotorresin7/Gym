"use server";

import { randomBytes } from "node:crypto";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { PaymentMethod, TeacherPayScheme } from "@prisma/client";

import { hashPassword, MANAGER_ROLES, requireUser } from "../auth";
import { getGym } from "../gym";
import { prisma } from "../prisma";
import { dayStart } from "../reports";
import {
  PAY_SCHEME_LABEL,
  PAYOUT_CATEGORY,
  periodLastDay,
  teacherDetail,
  validPeriod,
} from "../teachers";
import { formatMonth } from "../utils";
import { done, fail, num, optStr, str, type ActionState } from "./types";

function revalidate(id?: string) {
  revalidatePath("/admin/profesores");
  if (id) revalidatePath(`/admin/profesores/${id}`);
}

/**
 * Alta o edición de un profesor. Se guarda como usuario con rol Entrenador;
 * si no se le da contraseña, figura en clases y liquidaciones pero no entra
 * al panel.
 */
export async function saveTeacherAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();

  const id = optStr(form, "id");
  const name = str(form, "name");
  const email = str(form, "email").toLowerCase();
  const password = str(form, "password");
  const scheme = str(form, "payScheme") as TeacherPayScheme;
  const payScheme: TeacherPayScheme = scheme in PAY_SCHEME_LABEL ? scheme : "NONE";
  const payRate = num(form, "payRate");
  const wantsLogin = form.get("canLogin") === "on";

  if (!name) return fail("El nombre es obligatorio.");
  if (!email.includes("@")) return fail("Ingresá un email válido (se usa para identificarlo).");
  if (payScheme !== "NONE" && payRate <= 0) return fail("Indicá el valor que se le paga.");
  if (password && password.length < 8) return fail("La contraseña debe tener al menos 8 caracteres.");

  const existing = id ? await prisma.user.findFirst({ where: { id, gymId: gym.id } }) : null;
  if (id && !existing) return fail("El profesor no existe.");
  // Para darle acceso por primera vez hace falta una contraseña.
  if (wantsLogin && !password && !(existing?.canLogin ?? false))
    return fail("Para que entre al panel, poné una contraseña.");

  const disciplineIds = form.getAll("disciplineIds").map(String);
  const disciplines = await prisma.discipline.findMany({
    where: { gymId: gym.id, id: { in: disciplineIds } },
    select: { id: true },
  });

  const data = {
    name,
    email,
    phone: optStr(form, "phone"),
    dni: optStr(form, "dni"),
    bio: optStr(form, "bio"),
    bankAlias: optStr(form, "bankAlias"),
    teacherNotes: optStr(form, "teacherNotes"),
    payScheme,
    payRate: payScheme === "NONE" ? null : payRate,
    canLogin: wantsLogin,
    ...(password ? { passwordHash: await hashPassword(password) } : {}),
  };

  let savedId: string;
  try {
    if (existing) {
      await prisma.user.update({
        where: { id: existing.id },
        data: { ...data, teachesDisciplines: { set: disciplines } },
      });
      savedId = existing.id;
    } else {
      const created = await prisma.user.create({
        data: {
          ...data,
          gymId: gym.id,
          role: "TRAINER",
          // Sin acceso: una contraseña al azar que nadie conoce.
          passwordHash: data.passwordHash ?? (await hashPassword(randomBytes(24).toString("hex"))),
          teachesDisciplines: { connect: disciplines },
        },
      });
      savedId = created.id;
    }
  } catch {
    return fail("Ya existe un usuario con ese email.");
  }

  revalidate(savedId);
  revalidatePath("/admin/equipo");
  if (!existing) redirect(`/admin/profesores/${savedId}`);
  return done("Profesor guardado.");
}

/**
 * Paga la liquidación de un mes: la registra y crea el gasto correspondiente
 * (categoría «Profesores», pagado), así entra en Gastos y en los informes.
 */
export async function payTeacherAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const userId = str(form, "userId");
  const period = validPeriod(str(form, "period"));
  const amount = num(form, "amount");
  const method = (str(form, "method") || "TRANSFER") as PaymentMethod;
  if (amount <= 0) return fail("El importe debe ser mayor a cero.");

  const detail = await teacherDetail(gym.id, userId, period);
  if (!detail) return fail("El profesor no existe.");
  if (detail.payout) return fail("Ese mes ya está pagado.");

  const category =
    (await prisma.expenseCategory.findFirst({ where: { gymId: gym.id, name: PAYOUT_CATEGORY } })) ??
    (await prisma.expenseCategory.create({
      data: {
        gymId: gym.id,
        name: PAYOUT_CATEGORY,
        sortOrder: await prisma.expenseCategory.count({ where: { gymId: gym.id } }),
      },
    }));

  const monthLabel = formatMonth(dayStart(`${period}-15`));
  const notes = optStr(form, "notes");
  try {
    await prisma.$transaction(async (tx) => {
      const expense = await tx.expense.create({
        data: {
          gymId: gym.id,
          categoryId: category.id,
          description: `${detail.teacher.name} — ${monthLabel}`,
          amount,
          // El gasto corresponde al mes liquidado (último día), aunque se pague después.
          date: new Date(`${periodLastDay(period)}T12:00:00-03:00`),
          status: "PAID",
          paidAt: new Date(),
          method,
          notes: [
            `${detail.given} clases dadas · ${detail.attendances} presentes`,
            notes,
          ]
            .filter(Boolean)
            .join(" · "),
          createdById: user.id,
        },
      });
      await tx.teacherPayout.create({
        data: {
          gymId: gym.id,
          userId,
          period,
          scheme: detail.teacher.payScheme,
          rate: detail.rate,
          classes: detail.given,
          attendances: detail.attendances,
          computed: detail.computed,
          amount,
          notes,
          expenseId: expense.id,
          createdById: user.id,
        },
      });
    });
  } catch {
    return fail("Ese mes ya está pagado.");
  }

  revalidate(userId);
  revalidatePath("/admin/gastos");
  revalidatePath("/admin/informes");
  return done("Pago registrado. Quedó cargado en Gastos, categoría «Profesores».");
}

/** Anula un pago de liquidación cargado por error: borra también su gasto. */
export async function undoPayoutAction(form: FormData) {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const payout = await prisma.teacherPayout.findFirst({ where: { id: str(form, "id"), gymId: gym.id } });
  if (!payout) return;
  await prisma.$transaction([
    prisma.teacherPayout.delete({ where: { id: payout.id } }),
    ...(payout.expenseId ? [prisma.expense.deleteMany({ where: { id: payout.expenseId } })] : []),
  ]);
  revalidate(payout.userId);
  revalidatePath("/admin/gastos");
}

/** Suplencia: cambia el profesor de un turno puntual. */
export async function setSessionTrainerAction(form: FormData) {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const session = await prisma.classSession.findFirst({ where: { id: str(form, "sessionId"), gymId: gym.id } });
  if (!session) return;
  const trainerId = optStr(form, "trainerId");
  if (trainerId) {
    const ok = await prisma.user.count({ where: { id: trainerId, gymId: gym.id } });
    if (!ok) return;
  }
  await prisma.classSession.update({ where: { id: session.id }, data: { trainerId } });
  revalidatePath("/admin/turnos");
  revalidate();
}

