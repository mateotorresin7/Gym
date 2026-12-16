"use server";

import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";

import { MANAGER_ROLES, requireUser } from "../auth";
import { runEmailAutomations } from "../email-automations";
import { EVENT_KINDS, emailMode, emailProvider, gymVars, sendBulk, sendEmail, appUrl } from "../email";
import { renderHtml, renderText, SAMPLE_VARS } from "../email-render";
import { getGym } from "../gym";
import { membersWithoutQrEmail, QR_PER_HOUR, sendPendingQrCards, type QrAudience } from "../notifications";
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

type Audience = "ALL" | "ACTIVE" | "EXPIRED" | `DISC:${string}`;

async function audienceMembers(gymId: string, audience: Audience) {
  const members = await prisma.member.findMany({
    where: { gymId, suspended: false, marketingOptOut: false, email: { not: null } },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      memberships: {
        where: { status: { not: "CANCELLED" } },
        orderBy: { endDate: "desc" },
        take: 1,
        select: {
          endDate: true,
          disciplineId: true,
          plan: { select: { kind: true } },
          disciplines: { select: { id: true } },
        },
      },
    },
  });
  const now = new Date();
  return members
    .filter((m) => {
      const latest = m.memberships[0];
      if (audience === "ALL") return true;
      if (audience === "ACTIVE") return Boolean(latest && latest.endDate >= now);
      if (audience === "EXPIRED") return !latest || latest.endDate < now;
      const disc = audience.slice(5);
      if (!latest || latest.endDate < now) return false;
      return (
        latest.plan.kind === "FREE_PASS" ||
        latest.disciplineId === disc ||
        latest.disciplines.some((d) => d.id === disc)
      );
    })
    .filter((m) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m.email!.trim()))
    .map((m) => ({ id: m.id, firstName: m.firstName, lastName: m.lastName, email: m.email!.trim() }));
}

/** Cantidad de destinatarios de una promoción (para mostrar antes de enviar). */
export async function countAudience(audience: string) {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  return (await audienceMembers(gym.id, audience as Audience)).length;
}

export async function sendPromotionAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const user = await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const subject = str(form, "subject");
  const body = String(form.get("body") ?? "").replace(/\r\n/g, "\n").trim();
  const audience = (str(form, "audience") || "ALL") as Audience;
  if (!subject || !body) return fail("Completá asunto y texto.");
  if (!bool(form, "confirm")) return fail("Confirmá el envío tildando la casilla.");

  if (audience.startsWith("DISC:")) {
    const ok = await prisma.discipline.count({ where: { id: audience.slice(5), gymId: gym.id } });
    if (!ok) return fail("La disciplina no existe.");
  }

  const recipients = await audienceMembers(gym.id, audience);
  if (!recipients.length) return fail("No hay alumnos con email en ese grupo (o se dieron de baja).");
  // Gmail corta en ~500 por día y bloquearía también los avisos de cuota.
  if (emailProvider() !== "resend" && emailMode() === "live" && recipients.length > 450)
    return fail(
      `Son ${recipients.length} destinatarios y Gmail permite unos 500 correos por día (incluidos los avisos de cuota). Mandala por grupos, en días distintos.`,
    );

  const r = await sendBulk({ gym, subject, body, recipients, createdById: user.id });
  revalidate();
  if (r.failed && !r.sent) return fail(`No se pudo enviar (${r.failed} con error). Mirá el registro.`);
  return done(
    emailMode() === "simulated"
      ? `${r.simulated} correos registrados en modo prueba.`
      : `Enviado a ${r.sent} alumnos${r.failed ? ` (${r.failed} con error)` : ""}.`,
  );
}

const qrAudience = (value: string): QrAudience =>
  value === "ACTIVE" || value === "RESEND" ? value : "ALL";

/** Cuántos alumnos con email todavía no recibieron su carnet. */
export async function countPendingQr(audience: string) {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  return (await membersWithoutQrEmail(gym.id, qrAudience(audience))).length;
}

/** Manda el carnet QR a los que les falta, en tandas chicas. */
export async function sendQrToAllAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  if (!bool(form, "confirm")) return fail("Confirmá el envío tildando la casilla.");

  const r = await sendPendingQrCards({
    gymId: gym.id,
    audience: qrAudience(str(form, "audience")),
    intro: str(form, "intro").slice(0, 1000),
    createdById: user.id,
  });
  revalidate();
  if (r.simulated) return done(`${r.simulated} carnets registrados en modo prueba (no salieron).`);
  const rest = [
    r.failed && `${r.failed} con error (mirá el registro)`,
    r.remaining &&
      (r.hourlyLimit
        ? `faltan ${r.remaining}: salen hasta ${QR_PER_HOUR} por hora, seguí dentro de una hora`
        : `faltan ${r.remaining}: volvé a tocar el botón para seguir`),
  ].filter(Boolean);
  if (!r.sent) return rest.length ? fail(`No se envió ninguno: ${rest.join("; ")}.`) : done("No queda nadie pendiente en ese grupo.");
  return done(`Carnet enviado a ${r.sent} alumnos${rest.length ? `; ${rest.join("; ")}` : ""}.`);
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
