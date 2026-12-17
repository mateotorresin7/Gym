"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import type { Prisma } from "@prisma/client";

import { MANAGER_ROLES, requireUser } from "../auth";
import { campaignAudience, PER_HOUR, runCampaigns, type CampaignKind } from "../campaigns";
import { runEmailAutomations } from "../email-automations";
import { EVENT_KINDS, emailMode, emailProvider, gymVars, sendEmail, appUrl } from "../email";
import { renderHtml, renderText, SAMPLE_VARS } from "../email-render";
import { getGym } from "../gym";
import { prisma } from "../prisma";
import { bool, done, fail, num, str, type ActionState } from "./types";

const revalidate = () => revalidatePath("/admin/correos");

/** Guarda una plantilla. Las automáticas llevan su momento (`days`). */
export async function saveEmailTemplateAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const id = str(form, "id");

  const name = str(form, "name");
  const subject = str(form, "subject");
  const body = String(form.get("body") ?? "").replace(/\r\n/g, "\n").trim();
  if (!name) return fail("Poné un nombre para reconocer la plantilla.");
  if (!subject) return fail("El asunto es obligatorio.");
  if (!body) return fail("El texto del correo es obligatorio.");
  if (subject.length > 200) return fail("El asunto es demasiado largo.");
  if (body.length > 10_000) return fail("El texto es demasiado largo.");

  const existing = id
    ? await prisma.emailTemplate.findFirst({ where: { id, gymId: gym.id } })
    : null;
  if (id && !existing) return fail("La plantilla no existe.");

  const kind = existing?.kind ?? (str(form, "kind") === "INACTIVITY" ? "INACTIVITY" : "DUE_REMINDER");

  let days: number | null = null;
  if (kind === "DUE_REMINDER") {
    const n = Math.round(Math.abs(num(form, "days")));
    const when = str(form, "when");
    days = when === "before" ? -n : when === "after" ? n : 0;
    if (Math.abs(days) > 60) return fail("Elegí hasta 60 días antes o después del vencimiento.");
    if (when !== "on" && n === 0) return fail("Indicá cuántos días antes o después.");
  } else if (kind === "INACTIVITY") {
    days = Math.round(num(form, "days"));
    if (days < 1 || days > 90) return fail("Elegí entre 1 y 90 días sin asistir.");
  } else if (kind === "TRIAL_FOLLOWUP") {
    days = Math.round(num(form, "days"));
    if (days < 1 || days > 30) return fail("Elegí entre 1 y 30 días después de la clase.");
  }

  const data = { name, subject, body, days, enabled: bool(form, "enabled") };
  if (existing) {
    await prisma.emailTemplate.update({ where: { id: existing.id }, data });
  } else {
    await prisma.emailTemplate.create({ data: { ...data, gymId: gym.id, kind } });
  }
  revalidate();
  return done(existing ? "Plantilla guardada." : "Aviso creado.");
}

export async function deleteEmailTemplateAction(form: FormData) {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  // Las de evento no se borran (se desactivan): el sistema las necesita.
  await prisma.emailTemplate.deleteMany({
    where: { id: str(form, "id"), gymId: gym.id, kind: { notIn: EVENT_KINDS } },
  });
  revalidate();
}

/** Corre los avisos automáticos de hoy (lo mismo que hace el cron diario). */
export async function runAutomationsAction(
  _prev: ActionState,
  _form: FormData,
): Promise<ActionState> {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const r = await runEmailAutomations(gym);
  revalidate();
  const total = r.sent + r.simulated + r.failed;
  if (total === 0 && r.noEmail === 0) return done("No había avisos pendientes para hoy.");
  const parts = [
    r.sent && `${r.sent} enviados`,
    r.simulated && `${r.simulated} registrados en modo prueba`,
    r.failed && `${r.failed} con error`,
    r.noEmail && `${r.noEmail} alumnos sin email`,
  ].filter(Boolean);
  return done(`Listo: ${parts.join(", ")}.`);
}

/** Manda una plantilla con datos de ejemplo a una dirección, para revisarla. */
export async function sendTestEmailAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const user = await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const to = str(form, "to") || user.email;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return fail("El email de prueba no es válido.");

  const subject = str(form, "subject");
  const body = String(form.get("body") ?? "");
  if (!subject || !body.trim()) return fail("Completá asunto y texto antes de probar.");

  const vars = { ...SAMPLE_VARS, ...gymVars(gym) };
  const r = await sendEmail({
    gym,
    kind: "TEST",
    to,
    subject: `[Prueba] ${renderText(subject, vars)}`,
    html: renderHtml(body, vars, { gymName: gym.name, qrSrc: `${appUrl()}/qr/ejemplo` }),
    text: renderText(body, vars),
    createdById: user.id,
  });
  revalidate();
  if (r === "failed") return fail("No se pudo enviar. Mirá el error en el registro de abajo.");
  return done(r === "simulated" ? `Registrado en modo prueba (no sale hasta configurar el proveedor).` : `Prueba enviada a ${to}.`);
}

/** Cantidad de destinatarios de un envío (para mostrar antes de confirmar). */
export async function countRecipients(kind: CampaignKind, audience: string) {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  return (await campaignAudience(gym.id, kind, audience)).length;
}

/**
 * Deja el envío en marcha y manda la primera tanda después de responder: el
 * resto sale solo, cada hora (api/cron/tandas).
 */
async function launch(
  data: { kind: CampaignKind; audience: string; subject?: string; body: string },
  createdById: string,
): Promise<ActionState> {
  const gym = await getGym();
  const total = (await campaignAudience(gym.id, data.kind, data.audience)).length;
  if (!total) return fail("No hay alumnos con email pendientes en ese grupo.");

  await prisma.emailCampaign.create({ data: { ...data, gymId: gym.id, createdById } });
  after(() => runCampaigns(gym));
  revalidate();
  if (emailMode() === "simulated") return done(`Envío en marcha: ${total} correos en modo prueba (no salen).`);
  return done(
    emailProvider() === "resend" || total <= PER_HOUR
      ? `Envío en marcha a ${total} alumnos. Podés cerrar la página.`
      : `Envío en marcha a ${total} alumnos: salen solos, hasta ${PER_HOUR} por hora de 10 a 20 h. Podés cerrar la página.`,
  );
}

export async function sendPromotionAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const user = await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const subject = str(form, "subject");
  const body = String(form.get("body") ?? "").replace(/\r\n/g, "\n").trim();
  const audience = str(form, "audience") || "ALL";
  if (!subject || !body) return fail("Completá asunto y texto.");
  if (subject.length > 200) return fail("El asunto es demasiado largo.");
  if (body.length > 10_000) return fail("El texto es demasiado largo.");
  if (!bool(form, "confirm")) return fail("Confirmá el envío tildando la casilla.");

  if (audience.startsWith("DISC:")) {
    const ok = await prisma.discipline.count({ where: { id: audience.slice(5), gymId: gym.id } });
    if (!ok) return fail("La disciplina no existe.");
  }
  return launch({ kind: "PROMOTION", audience, subject, body }, user.id);
}

/** Manda el carnet QR a los que les falta, en tandas. */
export async function sendQrToAllAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  if (!bool(form, "confirm")) return fail("Confirmá el envío tildando la casilla.");
  const active = await prisma.emailCampaign.count({
    where: { gymId: gym.id, kind: "QR_CARD", status: "ACTIVE" },
  });
  if (active) return fail("Ya hay un envío del carnet en marcha. Esperá a que termine o cancelalo.");
  return launch(
    { kind: "QR_CARD", audience: str(form, "audience") || "ALL", body: str(form, "intro").slice(0, 1000) },
    user.id,
  );
}

/** Corta un envío en marcha: lo que ya salió, salió; el resto no se manda. */
export async function cancelCampaignAction(form: FormData) {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  await prisma.emailCampaign.updateMany({
    where: { id: str(form, "id"), gymId: gym.id, status: "ACTIVE" },
    data: { status: "CANCELLED", finishedAt: new Date() },
  });
  revalidate();
}

/** Marca o desmarca la baja de promociones de un alumno desde el panel. */
export async function toggleMarketingAction(form: FormData) {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const id = str(form, "memberId");
  const where: Prisma.MemberWhereInput = { id, gymId: gym.id };
  const m = await prisma.member.findFirst({ where, select: { marketingOptOut: true } });
  if (!m) return;
  await prisma.member.updateMany({ where, data: { marketingOptOut: !m.marketingOptOut } });
  revalidatePath(`/admin/socios/${id}`);
}
