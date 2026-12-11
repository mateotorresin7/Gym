"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { LeadStatus, ReferralSource } from "@prisma/client";

import { requireUser, STAFF_ROLES } from "../auth";
import { getGym } from "../gym";
import { sendLeadEmail } from "../leads";
import { prisma } from "../prisma";
import { clientIp, isRateLimited, recordFailure } from "../rate-limit";
import { REFERRAL_LABEL } from "../referral";
import { normalizeDni } from "../utils";
import { bool, date, done, fail, optStr, str, type ActionState } from "./types";

function revalidate(id?: string) {
  revalidatePath("/admin/prueba");
  if (id) revalidatePath(`/admin/prueba/${id}`);
  revalidatePath("/admin/turnos");
}

const sessionInclude = { select: { startsAt: true, gymClass: { select: { name: true } } } } as const;

/** Valida que el turno exista, sea futuro y no esté cancelado. */
async function trialSession(gymId: string, sessionId: string | null) {
  if (!sessionId) return null;
  const s = await prisma.classSession.findFirst({
    where: { id: sessionId, gymId, status: "SCHEDULED", startsAt: { gt: new Date() } },
    select: { id: true, startsAt: true, gymClass: { select: { name: true, disciplineId: true } } },
  });
  if (!s) throw new Error("Ese turno ya no está disponible. Elegí otro.");
  return s;
}

function leadFields(form: FormData) {
  const source = str(form, "referralSource");
  const dni = optStr(form, "dni");
  return {
    firstName: str(form, "firstName"),
    lastName: str(form, "lastName"),
    dni: dni ? normalizeDni(dni) : null,
    email: optStr(form, "email")?.toLowerCase() ?? null,
    phone: optStr(form, "phone"),
    birthDate: date(form, "birthDate"),
    disciplineId: optStr(form, "disciplineId"),
    referralSource: source in REFERRAL_LABEL ? (source as ReferralSource) : null,
    referralDetail: optStr(form, "referralDetail"),
    notes: optStr(form, "notes"),
  };
}

/** Alta o edición de un interesado desde recepción, con o sin clase agendada. */
export async function saveLeadAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser(STAFF_ROLES);
  const gym = await getGym();
  const id = optStr(form, "id");
  const data = leadFields(form);
  if (!data.firstName || !data.lastName) return fail("Nombre y apellido son obligatorios.");
  if (!data.email && !data.phone) return fail("Dejá al menos un teléfono o un email para contactarlo.");
  if (data.email && !data.email.includes("@")) return fail("El email no es válido.");

  const existing = id ? await prisma.lead.findFirst({ where: { id, gymId: gym.id } }) : null;
  if (id && !existing) return fail("El interesado no existe.");

  let session;
  try {
    const sessionId = optStr(form, "trialSessionId");
    // Al editar, conservar el turno ya agendado aunque haya pasado.
    session = sessionId && sessionId !== existing?.trialSessionId ? await trialSession(gym.id, sessionId) : null;
  } catch (e) {
    return fail((e as Error).message);
  }
  if (data.disciplineId) {
    const ok = await prisma.discipline.count({ where: { id: data.disciplineId, gymId: gym.id } });
    if (!ok) data.disciplineId = null;
  }

  const schedule = session
    ? {
        trialSessionId: session.id,
        trialAt: session.startsAt,
        status: "SCHEDULED" as LeadStatus,
        disciplineId: data.disciplineId ?? session.gymClass.disciplineId,
      }
    : {};

  const lead = existing
    ? await prisma.lead.update({ where: { id: existing.id }, data: { ...data, ...schedule }, include: { trialSession: sessionInclude } })
    : await prisma.lead.create({
        data: { ...data, ...schedule, gymId: gym.id, createdById: user.id },
        include: { trialSession: sessionInclude },
      });

  if (session && bool(form, "notify")) {
    await sendLeadEmail(gym, "TRIAL_BOOKED", lead, { createdById: user.id }).catch(() => null);
  }
  revalidate(lead.id);
  if (!existing) redirect(`/admin/prueba/${lead.id}?ok=creado`);
  return done(session ? "Guardado y clase agendada." : "Guardado.");
}

/** Agenda (o cambia) la clase de prueba. */
export async function scheduleTrialAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser(STAFF_ROLES);
  const gym = await getGym();
  const lead = await prisma.lead.findFirst({ where: { id: str(form, "id"), gymId: gym.id } });
  if (!lead) return fail("El interesado no existe.");
  if (lead.status === "CONVERTED") return fail("Ya es alumno.");
  let session;
  try {
    session = await trialSession(gym.id, optStr(form, "trialSessionId"));
  } catch (e) {
    return fail((e as Error).message);
  }
  if (!session) return fail("Elegí un turno.");
  const updated = await prisma.lead.update({
    where: { id: lead.id },
    data: {
      trialSessionId: session.id,
      trialAt: session.startsAt,
      status: "SCHEDULED",
      attendedAt: null,
      disciplineId: lead.disciplineId ?? session.gymClass.disciplineId,
    },
    include: { trialSession: sessionInclude },
  });
  let note = "";
  if (bool(form, "notify")) {
    const r = await sendLeadEmail(gym, "TRIAL_BOOKED", updated, { createdById: user.id }).catch(() => "failed");
    note =
      r === "sent"
        ? " Le mandamos la confirmación por mail."
        : r === "simulated"
          ? " Confirmación registrada en Correos (modo prueba)."
          : r === "no-email"
            ? " No tiene email: avisale por WhatsApp."
            : "";
  }
  revalidate(lead.id);
  return done(`Clase agendada.${note}`);
}

/** Vino / no vino / volver a «sin agendar». */
export async function setLeadStatusAction(form: FormData) {
  await requireUser(STAFF_ROLES);
  const gym = await getGym();
  const status = str(form, "status") as LeadStatus;
  if (!["ATTENDED", "NO_SHOW", "NEW"].includes(status)) return;
  const lead = await prisma.lead.findFirst({ where: { id: str(form, "id"), gymId: gym.id } });
  if (!lead || lead.status === "CONVERTED") return;
  await prisma.lead.update({
    where: { id: lead.id },
    data: {
      status,
      attendedAt: status === "ATTENDED" ? (lead.trialAt && lead.trialAt < new Date() ? lead.trialAt : new Date()) : null,
      lostReason: null,
      ...(status === "NEW" ? { trialSessionId: null, trialAt: null } : {}),
    },
  });
  revalidate(lead.id);
}

export async function loseLeadAction(form: FormData) {
  await requireUser(STAFF_ROLES);
  const gym = await getGym();
  const lead = await prisma.lead.findFirst({ where: { id: str(form, "id"), gymId: gym.id } });
  if (!lead || lead.status === "CONVERTED") return;
  const reason = str(form, "reason") === "Otro" ? optStr(form, "reasonOther") ?? "Otro" : optStr(form, "reason");
  await prisma.lead.update({
    where: { id: lead.id },
    data: { status: "LOST", lostReason: reason ?? "Sin motivo" },
  });
  revalidate(lead.id);
}

export async function sendLeadFollowupAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser(STAFF_ROLES);
  const gym = await getGym();
  const lead = await prisma.lead.findFirst({
    where: { id: str(form, "id"), gymId: gym.id },
    include: { trialSession: sessionInclude },
  });
  if (!lead) return fail("El interesado no existe.");
  const r = await sendLeadEmail(gym, "TRIAL_FOLLOWUP", lead, { createdById: user.id });
  revalidate(lead.id);
  if (r === "no-email") return fail("No tiene email cargado.");
  if (r === "disabled") return fail("La plantilla de seguimiento está desactivada en Correos.");
  if (r === "failed") return fail("No se pudo enviar. Revisá Correos.");
  return done(r === "simulated" ? "Registrado en Correos (modo prueba, no salió)." : "Correo enviado.");
}

export async function deleteLeadAction(form: FormData) {
  await requireUser(STAFF_ROLES);
  const gym = await getGym();
  await prisma.lead.deleteMany({ where: { id: str(form, "id"), gymId: gym.id, status: { not: "CONVERTED" } } });
  revalidate();
  redirect("/admin/prueba");
}

// ------------------------------------------------------------ Sitio público

/**
 * Pedido de clase de prueba desde el sitio. Sin login: se limita por IP
 * (cada pedido cuenta) para que nadie llene la base con basura.
 */
export async function requestTrialAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const gym = await getGym();
  // Campo trampa: los bots lo completan, las personas no lo ven.
  if (str(form, "website")) return done("¡Listo! Te escribimos a la brevedad.");

  const ip = await clientIp();
  if ((await isRateLimited("trial", ip)).limited)
    return fail("Recibimos varios pedidos seguidos desde esta conexión. Probá más tarde o escribinos por WhatsApp.");

  const data = leadFields(form);
  if (!data.firstName || !data.lastName) return fail("Completá tu nombre y apellido.");
  if (!data.phone && !data.email) return fail("Dejanos un teléfono o un email para confirmarte la clase.");
  if (data.email && !data.email.includes("@")) return fail("El email no es válido.");
  if (data.firstName.length > 60 || data.lastName.length > 60 || (data.notes?.length ?? 0) > 500)
    return fail("Algún dato es demasiado largo.");

  let session;
  try {
    session = await trialSession(gym.id, optStr(form, "trialSessionId"));
  } catch (e) {
    return fail((e as Error).message);
  }
  if (data.disciplineId) {
    const ok = await prisma.discipline.count({ where: { id: data.disciplineId, gymId: gym.id, active: true } });
    if (!ok) data.disciplineId = null;
  }

  await recordFailure("trial", ip);
  const lead = await prisma.lead.create({
    data: {
      ...data,
      birthDate: null,
      gymId: gym.id,
      fromWeb: true,
      ...(session
        ? {
            trialSessionId: session.id,
            trialAt: session.startsAt,
            status: "SCHEDULED" as LeadStatus,
            disciplineId: data.disciplineId ?? session.gymClass.disciplineId,
          }
        : {}),
    },
    include: { trialSession: sessionInclude },
  });
  if (session) await sendLeadEmail(gym, "TRIAL_BOOKED", lead).catch(() => null);
  revalidate();
  return done(
    session
      ? "¡Listo! Te esperamos en la clase. Si dejaste tu email, te mandamos la confirmación."
      : "¡Listo! Te contactamos para coordinar el día de tu clase.",
  );
}
