"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { Prisma, type PaymentMethod, type ReferralSource } from "@prisma/client";

import { MANAGER_ROLES, requireUser, STAFF_ROLES } from "../auth";
import { getGym } from "../gym";
import { prisma } from "../prisma";
import { FRIEND_DISCOUNT, type Discount } from "../discounts";
import { cancelDebt, changeMembershipPlan, setDiscount } from "../membership-edit";
import { assignMembership } from "../membership-service";
import { notifyPayment, notifyWelcome, sendQrCard } from "../notifications";
import { REFERRAL_LABEL } from "../referral";
import { formatDate, formatMoney, isMinor, normalizeDni } from "../utils";
import { parseDebtRef } from "../debt";
import { bool, date, done, fail, num, optStr, str, type ActionState } from "./types";

function memberFields(form: FormData) {
  const source = str(form, "referralSource");
  const referralSource = source in REFERRAL_LABEL ? (source as ReferralSource) : null;
  const birthDate = date(form, "birthDate");
  const minor = isMinor(birthDate);

  return {
    dni: normalizeDni(str(form, "dni")) || null,
    firstName: str(form, "firstName"),
    lastName: str(form, "lastName"),
    email: optStr(form, "email"),
    phone: optStr(form, "phone"),
    birthDate,
    address: optStr(form, "address"),
    emergencyName: optStr(form, "emergencyName"),
    emergencyPhone: optStr(form, "emergencyPhone"),
    medicalNotes: optStr(form, "medicalNotes"),
    notes: optStr(form, "notes"),
    referralSource,
    referralDetail: referralSource ? optStr(form, "referralDetail") : null,
    referredByMemberId: referralSource === "MEMBER" ? optStr(form, "referredByMemberId") : null,
    referredByUserId: referralSource === "STAFF" ? optStr(form, "referredByUserId") : null,
    // Los datos del tutor sólo se guardan para menores: si el alumno cumple 18
    // y se edita la ficha, quedan como estaban hasta que alguien los borre.
    ...(minor
      ? {
          guardianName: optStr(form, "guardianName"),
          guardianDni: optStr(form, "guardianDni") && normalizeDni(str(form, "guardianDni")),
          guardianPhone: optStr(form, "guardianPhone"),
          guardianEmail: optStr(form, "guardianEmail"),
          guardianRelationship: optStr(form, "guardianRelationship"),
        }
      : {}),
  };
}

type MemberData = ReturnType<typeof memberFields>;

/** Ficha ya cargada: si le faltaba el DNI o el tutor, se puede ir completando de a poco. */
type Current = { id: string; dni: string | null; guardianName: string | null; guardianPhone: string | null };

async function validate(gymId: string, data: MemberData, current?: Current): Promise<string | null> {
  const dniPending = !data.dni && current && !current.dni;
  if (!dniPending && (data.dni ?? "").length < 6) return "El DNI debe tener al menos 6 dígitos.";
  if (!data.firstName) return "El nombre es obligatorio.";
  if (!data.lastName) return "El apellido es obligatorio.";

  const guardianPending = current && !(current.guardianName && current.guardianPhone);
  if (isMinor(data.birthDate) && !guardianPending) {
    if (!data.guardianName || !data.guardianPhone)
      return "El alumno es menor de edad: cargá al menos el nombre y el teléfono del tutor.";
  }

  if (data.referralSource === "MEMBER") {
    if (!data.referredByMemberId) return "Elegí qué alumno lo recomendó.";
    if (data.referredByMemberId === current?.id) return "Un alumno no puede recomendarse a sí mismo.";
    const ok = await prisma.member.count({ where: { id: data.referredByMemberId, gymId } });
    if (!ok) return "El alumno que recomienda no existe.";
  }
  if (data.referralSource === "STAFF") {
    if (!data.referredByUserId) return "Elegí qué profesor o integrante del equipo lo recomendó.";
    const ok = await prisma.user.count({ where: { id: data.referredByUserId, gymId } });
    if (!ok) return "La persona del equipo elegida no existe.";
  }
  return null;
}

const MAX_PHOTO_BYTES = 600 * 1024;
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

function photoFile(form: FormData): File | null {
  const file = form.get("photo");
  return file instanceof File && file.size > 0 ? file : null;
}

/** Revisa la foto antes de guardar nada, para no dejar un alta a medias. */
function photoError(form: FormData): string | null {
  const file = photoFile(form);
  if (!file) return null;
  if (!PHOTO_TYPES.includes(file.type)) return "La foto tiene que ser JPG, PNG o WEBP.";
  if (file.size > MAX_PHOTO_BYTES) return "La foto es demasiado grande.";
  return null;
}

/**
 * Guarda la foto que vino en el formulario (el navegador ya la achicó). Un
 * campo "removePhoto" la borra. Sin archivo ni marca, no toca nada.
 */
async function savePhoto(memberId: string, form: FormData) {
  if (bool(form, "removePhoto")) {
    await prisma.memberPhoto.deleteMany({ where: { memberId } });
    return;
  }
  const file = photoFile(form);
  if (!file) return;
  const data = Buffer.from(await file.arrayBuffer());
  await prisma.memberPhoto.upsert({
    where: { memberId },
    create: { memberId, mime: file.type, data },
    update: { mime: file.type, data },
  });
}

export async function createMemberAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const user = await requireUser(STAFF_ROLES);
  const gym = await getGym();
  const data = memberFields(form);

  const error = await validate(gym.id, data);
  if (error) return fail(error);

  const duplicated = await prisma.member.findUnique({
    where: { gymId_dni: { gymId: gym.id, dni: data.dni! } },
  });
  if (duplicated) return fail(`Ya existe un socio con el DNI ${data.dni}.`);

  const badPhoto = photoError(form);
  if (badPhoto) return fail(badPhoto);

  // Si viene de una clase de prueba, el interesado tiene que seguir abierto.
  const leadId = optStr(form, "leadId");
  const lead = leadId
    ? await prisma.lead.findFirst({ where: { id: leadId, gymId: gym.id, memberId: null } })
    : null;

  const member = await prisma.member.create({
    data: { ...data, gymId: gym.id, createdById: user.id },
  });
  await savePhoto(member.id, form);

  // Alta con membresía en el mismo paso (opcional).
  const planId = str(form, "planId");
  let paymentId: string | null = null;
  if (planId) {
    try {
      const res = await assignMembership({
        memberId: member.id,
        ...planInputs(form),
        startDate: date(form, "startDate") ?? new Date(),
        amount: num(form, "amount"),
        method: (str(form, "method") || "CASH") as PaymentMethod,
        registerPayment: bool(form, "registerPayment"),
        paidAmount: paidNow(form),
        userId: user.id,
        promotionId: optStr(form, "promotionId"),
      });
      if (res.payment) paymentId = res.payment.id;
    } catch (e) {
      // El alta es todo o nada: si la cuota no se pudo registrar, se deshace
      // el alumno recién creado para que al corregir y reenviar no choque con
      // su propio DNI.
      await prisma.member.delete({ where: { id: member.id } });
      return fail(e instanceof Error ? e.message : "No se pudo asignar el plan.");
    }
  }

  if (lead) {
    await prisma.lead.update({
      where: { id: lead.id },
      data: { status: "CONVERTED", memberId: member.id, convertedAt: new Date() },
    });
    revalidatePath("/admin/prueba");
  }

  // Bienvenida con el carnet QR (y el comprobante si pagó), después de responder.
  after(async () => {
    await notifyWelcome(member.id, user.id).catch(() => null);
    if (paymentId) await notifyPayment(paymentId, user.id).catch(() => null);
  });

  revalidatePath("/admin/socios");
  redirect(`/admin/socios/${member.id}?ok=creado`);
}

export async function updateMemberAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  await requireUser(STAFF_ROLES);
  const gym = await getGym();
  const id = str(form, "id");
  const data = memberFields(form);

  const current = await prisma.member.findFirst({
    where: { id, gymId: gym.id },
    select: { id: true, dni: true, guardianName: true, guardianPhone: true },
  });
  if (!current) return fail("El alumno no existe.");

  const error = await validate(gym.id, data, current);
  if (error) return fail(error);

  const duplicated =
    data.dni &&
    (await prisma.member.findFirst({
      where: { gymId: gym.id, dni: data.dni, NOT: { id } },
    }));
  if (duplicated) return fail(`Otro socio ya usa el DNI ${data.dni}.`);

  const badPhoto = photoError(form);
  if (badPhoto) return fail(badPhoto);

  await prisma.member.update({ where: { id }, data });
  await savePhoto(id, form);

  revalidatePath(`/admin/socios/${id}`);
  revalidatePath("/admin/socios");
  return done("Datos actualizados.");
}

/** Baja (suspensión) con motivo: queda registrada para los informes. */
export async function suspendMemberAction(form: FormData) {
  const user = await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const id = str(form, "id");
  const reason = str(form, "reason") === "Otro" ? str(form, "reasonOther") || "Otro" : str(form, "reason");
  if (!reason) return;
  const member = await prisma.member.findFirst({ where: { id, gymId: gym.id } });
  if (!member || member.suspended) return;

  await prisma.$transaction([
    prisma.member.update({ where: { id }, data: { suspended: true } }),
    prisma.memberLeave.create({
      data: {
        gymId: gym.id,
        memberId: id,
        startedAt: date(form, "startedAt") ?? new Date(),
        reason: reason.slice(0, 120),
        notes: optStr(form, "notes"),
        createdById: user.id,
      },
    }),
  ]);
  revalidatePath(`/admin/socios/${id}`);
  revalidatePath("/admin/socios");
}

export async function reactivateMemberAction(form: FormData) {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const id = str(form, "id");
  const member = await prisma.member.findFirst({ where: { id, gymId: gym.id } });
  if (!member || !member.suspended) return;

  await prisma.$transaction([
    prisma.member.update({ where: { id }, data: { suspended: false } }),
    prisma.memberLeave.updateMany({
      where: { memberId: id, endedAt: null },
      data: { endedAt: new Date() },
    }),
  ]);
  revalidatePath(`/admin/socios/${id}`);
  revalidatePath("/admin/socios");
}

export async function deleteMemberAction(form: FormData) {
  await requireUser(["OWNER"]);
  const gym = await getGym();
  const id = str(form, "id");
  // Borra cuotas, pagos y asistencias del alumno: se pide confirmación explícita.
  if (!bool(form, "confirm")) return;
  await prisma.member.deleteMany({ where: { id, gymId: gym.id } });
  revalidatePath("/admin/socios");
  redirect("/admin/socios?ok=eliminado");
}

/** "Cobrado ahora": vacío = el total de la cuota; menos = queda deuda. */
function paidNow(form: FormData): number | null {
  return str(form, "paidAmount") === "" ? null : Math.max(num(form, "paidAmount"), 0);
}

function planInputs(form: FormData) {
  return {
    planId: str(form, "planId"),
    disciplineId: optStr(form, "disciplineId"),
    disciplineIds: form.getAll("disciplineIds").map(String),
    groupMemberIds: form.getAll("groupMemberIds").map(String),
  };
}

/** Descuento elegido en el formulario (ver DiscountFields). */
function discountInput(form: FormData): Discount {
  const kind = str(form, "discountKind");
  const reason = optStr(form, "discountReason");
  const friend = FRIEND_DISCOUNT[kind];
  if (friend)
    return { percent: friend.percent, amount: 0, reason: reason ? `${friend.label}: ${reason}` : friend.label };
  if (kind !== "PERCENT" && kind !== "AMOUNT") return { percent: 0, amount: 0, reason: null };
  const value = num(form, "discountValue");
  if (value <= 0) throw new Error("Indicá de cuánto es el descuento.");
  if (kind === "PERCENT" && value > 100) throw new Error("El porcentaje tiene que estar entre 1 y 100.");
  return kind === "PERCENT"
    ? { percent: value, amount: 0, reason }
    : { percent: 0, amount: value, reason };
}

function revalidateMoney() {
  revalidatePath("/admin/socios", "layout");
  revalidatePath("/admin/pagos");
  revalidatePath("/admin");
}

const errorText = (e: unknown, fallback: string) =>
  e instanceof Prisma.PrismaClientKnownRequestError || !(e instanceof Error) ? fallback : e.message;

/** Cambia el plan de una cuota vigente sin tocar su vencimiento. */
export async function changePlanAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  try {
    const r = await prisma.$transaction((tx) =>
      changeMembershipPlan(tx, {
        gymId: gym.id,
        memberId: str(form, "memberId"),
        membershipId: str(form, "membershipId"),
        planId: str(form, "planId"),
        disciplineId: optStr(form, "disciplineId"),
        disciplineIds: form.getAll("disciplineIds").map(String),
        useNewPrice: str(form, "priceMode") === "plan",
      }),
    );
    revalidateMoney();
    return done(
      `Listo: pasó a ${r.planName}, con el mismo vencimiento (${formatDate(r.endDate)}).` +
        (r.due > 0 ? ` Debe ${formatMoney(r.due)} de esta cuota.` : "") +
        (r.untracked
          ? " Esta cuota ya venía paga, así que no se generó deuda: si hay una diferencia, agregala en «Cargar deuda»."
          : ""),
    );
  } catch (e) {
    return fail(errorText(e, "No se pudo cambiar el plan."));
  }
}

/** Pone, cambia o quita el descuento de una cuota o un cargo ya registrados. */
export async function discountMembershipAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const target = parseDebtRef(optStr(form, "debtRef"));
  if (!target) return fail("Elegí a qué se aplica.");
  try {
    const discount = discountInput(form);
    const r = await prisma.$transaction((tx) =>
      setDiscount(tx, { gymId: gym.id, memberId: str(form, "memberId"), target, discount }),
    );
    revalidateMoney();
    const head = r.off > 0 ? `Descuento de ${formatMoney(r.off)} aplicado.` : "Quedó sin descuento.";
    return done(`${head} Vale ${formatMoney(r.price)}${r.due > 0 ? ` y debe ${formatMoney(r.due)}` : " y no debe nada"}.`);
  } catch (e) {
    return fail(errorText(e, "No se pudo guardar el descuento."));
  }
}

/** Cancela una deuda sin registrarla como pagada: no suma a la caja. */
export async function cancelDebtAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const target = parseDebtRef(optStr(form, "debtRef"));
  const reason = str(form, "reason").slice(0, 200);
  if (!target) return fail("Elegí la deuda.");
  if (!reason) return fail("Escribí el motivo.");
  if (!bool(form, "confirm")) return fail("Confirmá tildando la casilla.");
  try {
    const due = await prisma.$transaction((tx) =>
      cancelDebt(tx, { gymId: gym.id, memberId: str(form, "memberId"), target, reason, by: user.name }),
    );
    revalidateMoney();
    return done(`Deuda de ${formatMoney(due)} cancelada. No sumó a la caja.`);
  } catch (e) {
    return fail(errorText(e, "No se pudo cancelar la deuda."));
  }
}

export async function renewMembershipAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const user = await requireUser(STAFF_ROLES);
  const memberId = str(form, "memberId");
  const planId = str(form, "planId");
  if (!planId) return fail("Elegí un plan.");

  const gym = await getGym();
  const exists = await prisma.member.count({ where: { id: memberId, gymId: gym.id } });
  if (!exists) return fail("El alumno no existe.");

  // Cuota que ya estaba paga antes de usar el sistema: sólo dueño y recepción,
  // porque habilita al alumno sin dejar un pago ni una deuda.
  const paidBefore = bool(form, "paidBefore");
  const paidUntil = paidBefore ? date(form, "endDate") : null;
  if (paidBefore && !MANAGER_ROLES.includes(user.role))
    return fail("Sólo el dueño o recepción pueden cargar una cuota que ya venía paga.");
  if (paidBefore && !paidUntil) return fail("Indicá hasta qué fecha tiene paga la cuota.");

  let paymentId: string | null = null;
  let due = 0;
  try {
    const discount = discountInput(form);
    const res = await assignMembership({
      memberId,
      ...planInputs(form),
      startDate: date(form, "startDate") ?? new Date(),
      amount: num(form, "amount"),
      method: (str(form, "method") || "CASH") as PaymentMethod,
      registerPayment: bool(form, "registerPayment"),
      paidAmount: paidNow(form),
      userId: user.id,
      paidUntil,
      note: optStr(form, "notes"),
      discountAmount: discount.amount,
      discountPercent: discount.percent,
      discountReason: discount.reason,
      promotionId: optStr(form, "promotionId"),
    });
    paymentId = res.payment?.id ?? null;
    due = paidUntil ? 0 : Number(res.membership.price) - Number(res.payment?.amount ?? 0);
  } catch (e) {
    return fail(e instanceof Error ? e.message : "No se pudo renovar la cuota.");
  }

  if (paymentId) {
    const id = paymentId;
    after(() => notifyPayment(id, user.id).catch(() => null));
  }

  revalidatePath("/admin/socios", "layout");
  revalidatePath("/admin");
  if (paidUntil)
    return done(`Listo: cuota paga hasta el ${formatDate(paidUntil)}. No sumó a la caja ni mandó correo.`);
  return done(
    due > 0.009
      ? `Cuota registrada. Queda un saldo pendiente de $ ${due.toLocaleString("es-AR")}.`
      : "Cuota registrada.",
  );
}

export async function registerPaymentAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const user = await requireUser(STAFF_ROLES);
  const gym = await getGym();
  const memberId = str(form, "memberId");
  const exists = await prisma.member.count({ where: { id: memberId, gymId: gym.id } });
  if (!exists) return fail("El alumno no existe.");

  // Pago a cuenta de una cuota o de un cargo con saldo (o pago suelto).
  const target = parseDebtRef(optStr(form, "debtRef"));
  let concept = optStr(form, "concept");
  let membershipId: string | null = null;
  let chargeId: string | null = null;
  if (target && "membershipId" in target) {
    const membership = await prisma.membership.findFirst({
      where: { id: target.membershipId, memberId, gymId: gym.id },
      include: { plan: true },
    });
    if (!membership) return fail("La cuota elegida no existe.");
    membershipId = membership.id;
    concept ??= `Pago a cuenta — cuota ${membership.plan.name}`;
  } else if (target) {
    const charge = await prisma.charge.findFirst({
      where: { id: target.chargeId, memberId, gymId: gym.id, cancelled: false },
    });
    if (!charge) return fail("El cargo elegido no existe.");
    chargeId = charge.id;
    concept ??= charge.concept;
  }

  let result: { paymentId: string | null; off: number; left: number };
  try {
    const discount = discountInput(form);
    const hasDiscount = discount.percent > 0 || discount.amount > 0;
    if (hasDiscount && !target) return fail("Elegí la deuda a la que va el descuento.");
    if (hasDiscount && !MANAGER_ROLES.includes(user.role))
      return fail("Sólo el dueño o recepción pueden hacer descuentos.");

    // Descuento y pago van juntos: si uno falla, no queda el otro a medias.
    result = await prisma.$transaction(async (tx) => {
      const applied =
        hasDiscount && target
          ? await setDiscount(tx, { gymId: gym.id, memberId, target, discount })
          : null;
      // Con descuento, el importe vacío es todo lo que queda por pagar.
      const amount = applied && str(form, "amount") === "" ? applied.due : num(form, "amount");
      if (applied && amount > applied.due)
        throw new Error(`Con el descuento quedan ${formatMoney(applied.due)} por pagar: revisá el importe.`);
      if (applied ? amount < 0 : amount <= 0) throw new Error("El importe debe ser mayor a cero.");
      const payment =
        amount > 0
          ? await tx.payment.create({
              data: {
                gymId: gym.id,
                memberId,
                membershipId,
                chargeId,
                amount,
                method: (str(form, "method") || "CASH") as PaymentMethod,
                concept: concept ?? "Pago",
                paidAt: date(form, "paidAt") ?? new Date(),
                createdById: user.id,
              },
            })
          : null;
      return { paymentId: payment?.id ?? null, off: applied?.off ?? 0, left: applied ? applied.due - amount : 0 };
    });
  } catch (e) {
    return fail(errorText(e, "No se pudo registrar el pago."));
  }
  const { paymentId, off, left } = result;
  if (paymentId) after(() => notifyPayment(paymentId, user.id).catch(() => null));

  revalidateMoney();
  return done(
    [
      off > 0 && `Descuento de ${formatMoney(off)} aplicado.`,
      paymentId && "Pago registrado.",
      left > 0.009 && `Queda debiendo ${formatMoney(left)}.`,
    ]
      .filter(Boolean)
      .join(" "),
  );
}

export async function deletePaymentAction(form: FormData) {
  await requireUser(MANAGER_ROLES);
  const id = str(form, "id");
  const payment = await prisma.payment.findUnique({ where: { id } });
  if (!payment) return;
  await prisma.payment.delete({ where: { id } });
  revalidatePath(`/admin/socios/${payment.memberId}`);
  revalidatePath("/admin/pagos");
}

/** Envía el carnet QR por correo al alumno (o a su tutor). */
export async function sendQrCardAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const user = await requireUser(STAFF_ROLES);
  const gym = await getGym();
  const memberId = str(form, "memberId");
  const exists = await prisma.member.count({ where: { id: memberId, gymId: gym.id } });
  if (!exists) return fail("El alumno no existe.");

  const r = await sendQrCard(memberId, user.id);
  revalidatePath(`/admin/socios/${memberId}`);
  if (r === "no-email") return fail("El alumno no tiene email cargado (ni su tutor).");
  if (r === "failed") return fail("No se pudo enviar. Mirá el detalle en Correos.");
  return done(r === "simulated" ? "Registrado (modo prueba: el correo no sale hasta configurar el proveedor)." : "Carnet enviado por correo.");
}

// ------------------------------------------------------------------ Cargos

/** Carga una deuda que no es una cuota: matrícula, indumentaria, examen… */
export async function addChargeAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser(STAFF_ROLES);
  const gym = await getGym();
  const memberId = str(form, "memberId");
  const concept = str(form, "concept");
  const amount = num(form, "amount");
  if (!concept) return fail("Escribí el concepto del cargo.");
  if (amount <= 0) return fail("El importe debe ser mayor a cero.");
  const exists = await prisma.member.count({ where: { id: memberId, gymId: gym.id } });
  if (!exists) return fail("El alumno no existe.");

  await prisma.charge.create({
    data: {
      gymId: gym.id,
      memberId,
      concept,
      amount,
      date: date(form, "date") ?? new Date(),
      notes: optStr(form, "notes"),
      createdById: user.id,
    },
  });
  revalidatePath(`/admin/socios/${memberId}`);
  revalidatePath("/admin/pagos");
  return done("Cargo agregado: ya suma a la deuda del alumno.");
}

/** Anula un cargo: deja de sumar a la deuda. Los pagos hechos quedan registrados. */
export async function cancelChargeAction(form: FormData) {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const charge = await prisma.charge.findFirst({ where: { id: str(form, "id"), gymId: gym.id } });
  if (!charge) return;
  await prisma.charge.update({ where: { id: charge.id }, data: { cancelled: true } });
  revalidatePath(`/admin/socios/${charge.memberId}`);
  revalidatePath("/admin/pagos");
}
