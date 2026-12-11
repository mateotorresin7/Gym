"use server";

import { revalidatePath } from "next/cache";

import { requireUser, STAFF_ROLES } from "../auth";
import { memberDebt } from "../debt";
import { eventTemplate, sendTemplate } from "../email";
import { getGym } from "../gym";
import { mpMode } from "../mercadopago";
import { createDebtLink, createRenewalLink, linkUrl } from "../payment-links";
import { prisma } from "../prisma";
import { formatDate, formatMoney } from "../utils";
import { done, fail, str, type ActionState } from "./types";

const revalidate = (memberId: string) => revalidatePath(`/admin/socios/${memberId}`);

async function memberOfGym(memberId: string) {
  const gym = await getGym();
  const member = await prisma.member.findFirst({ where: { id: memberId, gymId: gym.id } });
  return { gym, member };
}

export async function createPaymentLinkAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const user = await requireUser(STAFF_ROLES);
  if (mpMode() === "off") return fail("Mercado Pago no está configurado.");
  const { gym, member } = await memberOfGym(str(form, "memberId"));
  if (!member) return fail("El alumno no existe.");

  try {
    if (str(form, "kind") === "DEBT") {
      const debt = await memberDebt(gym.id, member.id);
      const item = debt.items.find((i) => i.membershipId === str(form, "membershipId"));
      if (!item) return fail("Esa cuota no tiene saldo pendiente.");
      await createDebtLink(gym, member.id, item.membershipId, item.due, item.label, user.id);
    } else {
      await createRenewalLink(gym, member.id, user.id);
    }
  } catch (e) {
    return fail(e instanceof Error ? e.message : "No se pudo crear el link.");
  }
  revalidate(member.id);
  return done("Link creado. Copialo, mandalo por WhatsApp o por correo.");
}

export async function cancelPaymentLinkAction(form: FormData) {
  await requireUser(STAFF_ROLES);
  const gym = await getGym();
  const link = await prisma.paymentLink.findFirst({
    where: { id: str(form, "id"), gymId: gym.id, status: "PENDING" },
  });
  if (!link) return;
  await prisma.paymentLink.update({ where: { id: link.id }, data: { status: "CANCELLED" } });
  revalidate(link.memberId);
}

export async function emailPaymentLinkAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const user = await requireUser(STAFF_ROLES);
  const gym = await getGym();
  const link = await prisma.paymentLink.findFirst({
    where: { id: str(form, "id"), gymId: gym.id, status: "PENDING" },
    include: { member: true },
  });
  if (!link) return fail("El link no existe o ya no está pendiente.");
  const template = await eventTemplate(gym.id, "PAYMENT_LINK");
  if (!template) return fail("Falta la plantilla de link de pago.");

  const r = await sendTemplate({
    gym,
    template,
    member: link.member,
    vars: {
      nombre: link.member.firstName,
      apellido: link.member.lastName,
      nombre_completo: `${link.member.firstName} ${link.member.lastName}`,
      dni: link.member.dni,
      plan: link.title,
      monto: formatMoney(link.amount),
      vencimiento: formatDate(link.expiresAt),
      link_pago: linkUrl(link.token),
    },
    createdById: user.id,
  });
  revalidate(link.memberId);
  if (r === "no-email") return fail("El alumno no tiene email cargado (ni su tutor).");
  if (r === "failed") return fail("No se pudo enviar. Mirá el detalle en Correos.");
  return done(r === "simulated" ? "Registrado en modo prueba (el correo no sale hasta configurar el proveedor)." : "Link enviado por correo.");
}
