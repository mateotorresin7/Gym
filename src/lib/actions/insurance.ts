"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import type { PaymentMethod, Prisma } from "@prisma/client";

import { MANAGER_ROLES, requireUser } from "../auth";
import { PAYMENT_METHOD_LABEL } from "../expenses";
import { getGym } from "../gym";
import { INSURANCE_NAME, insuranceEnd } from "../insurance";
import { notifyPayment } from "../notifications";
import { prisma } from "../prisma";
import { formatDate, toDateInput } from "../utils";
import { date, done, fail, num, str, type ActionState } from "./types";

const noon = (ymd: string) => new Date(`${ymd}T12:00:00`);

/** Vigencia de 6 meses desde una fecha, guardada al mediodía. */
function coverage(start: Date) {
  const ymd = toDateInput(start);
  return { startDate: noon(ymd), endDate: noon(insuranceEnd(ymd)) };
}

function revalidate(memberId?: string) {
  if (memberId) revalidatePath(`/admin/socios/${memberId}`);
  revalidatePath("/admin/seguros");
  revalidatePath("/admin/pagos");
  revalidatePath("/admin/informes");
}

function overlapping(
  db: Prisma.TransactionClient,
  memberId: string,
  c: ReturnType<typeof coverage>,
  exceptId?: string,
) {
  return db.insurance.findFirst({
    where: {
      memberId,
      startDate: { lt: c.endDate },
      endDate: { gt: c.startDate },
      ...(exceptId ? { id: { not: exceptId } } : {}),
    },
  });
}

const overlapText = (o: { startDate: Date; endDate: Date }) =>
  `Ya tiene un seguro del ${formatDate(o.startDate)} al ${formatDate(o.endDate)}: corregí ese o elegí otra fecha de inicio.`;

/** Registra el seguro o su renovación, cobrándolo en el momento o ya pago de antes. */
export async function addInsuranceAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const memberId = str(form, "memberId");
  if (!(await prisma.member.count({ where: { id: memberId, gymId: gym.id } }))) return fail("El alumno no existe.");

  const start = date(form, "startDate");
  if (!start) return fail("Poné la fecha de inicio del seguro.");
  const charge = str(form, "mode") === "CHARGE";
  const amount = num(form, "amount");
  const method = str(form, "method") || "CASH";
  if (charge && amount <= 0) return fail("Poné cuánto pagó.");
  if (charge && !(method in PAYMENT_METHOD_LABEL)) return fail("Elegí el medio de pago.");

  const period = coverage(start);
  const paidAt = date(form, "paidAt") ?? (charge ? new Date() : period.startDate);
  const result = await prisma.$transaction(async (tx) => {
    const other = await overlapping(tx, memberId, period);
    if (other) return { error: overlapText(other) };
    const payment = charge
      ? await tx.payment.create({
          data: {
            gymId: gym.id,
            memberId,
            amount,
            method: method as PaymentMethod,
            concept: INSURANCE_NAME,
            paidAt,
            createdById: user.id,
          },
        })
      : null;
    await tx.insurance.create({
      data: { gymId: gym.id, memberId, ...period, paidAt, paymentId: payment?.id ?? null, createdById: user.id },
    });
    return { paymentId: payment?.id };
  });
  if (result.error) return fail(result.error);

  const { paymentId } = result;
  if (paymentId) after(() => notifyPayment(paymentId, user.id).catch(() => null));
  revalidate(memberId);
  return done(
    `Seguro registrado: vence el ${formatDate(period.endDate)}.${charge ? " El cobro quedó en Pagos." : " No sumó a la caja."}`,
  );
}

/** Corrige las fechas de un seguro: el vencimiento se vuelve a calcular. */
export async function updateInsuranceAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const current = await prisma.insurance.findFirst({ where: { id: str(form, "id"), gymId: gym.id } });
  if (!current) return fail("Ese seguro ya no existe.");
  const start = date(form, "startDate");
  const paidAt = date(form, "paidAt");
  if (!start || !paidAt) return fail("Completá las dos fechas.");

  const period = coverage(start);
  const other = await overlapping(prisma, current.memberId, period, current.id);
  if (other) return fail(overlapText(other));

  const paidChanged = toDateInput(paidAt) !== toDateInput(current.paidAt);
  await prisma.$transaction(async (tx) => {
    await tx.insurance.update({
      where: { id: current.id },
      data: { ...period, ...(paidChanged ? { paidAt } : {}) },
    });
    // El cobro lleva la misma fecha: si no, la ficha y los informes no coinciden.
    if (paidChanged && current.paymentId)
      await tx.payment.update({ where: { id: current.paymentId }, data: { paidAt } });
  });
  revalidate(current.memberId);
  return done(`Corregido: vence el ${formatDate(period.endDate)}.`);
}

/** Borra el registro del seguro. Si tuvo un cobro, ese queda en Pagos. */
export async function deleteInsuranceAction(form: FormData) {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const current = await prisma.insurance.findFirst({ where: { id: str(form, "id"), gymId: gym.id } });
  if (!current) return;
  await prisma.insurance.delete({ where: { id: current.id } });
  revalidate(current.memberId);
}

/** Marca varios alumnos con el seguro pago desde su fecha de alta, sin sumar a la caja. */
export async function bulkInsuranceAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const ids = form.getAll("memberIds").filter((v): v is string => typeof v === "string");
  if (!ids.length) return fail("Marcá al menos un alumno.");

  const count = await prisma.$transaction(async (tx) => {
    const members = await tx.member.findMany({
      where: { id: { in: ids }, gymId: gym.id, insurances: { none: {} } },
      select: { id: true, joinedAt: true },
    });
    const data = members.map((m) => {
      const period = coverage(m.joinedAt);
      return { gymId: gym.id, memberId: m.id, ...period, paidAt: period.startDate, createdById: user.id };
    });
    return (await tx.insurance.createMany({ data })).count;
  });
  revalidatePath("/admin/socios", "layout");
  revalidate();
  return done(`Seguro registrado a ${count} alumno${count === 1 ? "" : "s"}, desde su fecha de alta.`);
}
