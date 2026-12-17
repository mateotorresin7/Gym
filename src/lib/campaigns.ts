import "server-only";

import type { EmailCampaign, Prisma } from "@prisma/client";

import { appUrl, emailMode, emailProvider, gymVars, pauseBetweenEmails, recipientOf, sendEmail, unsubscribeToken } from "./email";
import { renderHtml, renderText, type EmailVars } from "./email-render";
import type { Gym } from "./gym";
import { sendQrCard } from "./notifications";
import { prisma } from "./prisma";

/**
 * Envíos a muchos alumnos (carnet QR y promociones), en tandas. El panel crea
 * el envío y el cron (api/cron/tandas) manda una tanda por hora hasta terminar.
 */

export type CampaignKind = "QR_CARD" | "PROMOTION";

/** Por Gmail o SMTP: de a uno, con pausa, y hasta esta cantidad por hora entre todos los envíos. */
export const PER_HOUR = 20;
const PAUSE_MS = 8_000;
/** Corta antes del límite de 300 s de la función: lo que falte sale en la próxima. */
const TIME_BUDGET_MS = 240_000;
/** Después de tantos errores con el mismo alumno, no se insiste. */
const MAX_ATTEMPTS = 5;
/** Al reenviar el carnet: no a quien lo recibió hace menos de esto. */
const QR_RESEND_AFTER_MS = 12 * 60 * 60_000;

type Recipient = { id: string; firstName: string; lastName: string; email: string };

const isEmail = (value: string | null) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value ?? "");

/**
 * Carnet QR. ALL y ACTIVE: alumnos con email (propio o del tutor) a los que
 * nunca se les mandó. RESEND: se les mandó pero todavía no lo usaron en el
 * kiosco, por si no les llegó; primero el que espera hace más.
 */
async function qrAudience(gymId: string, audience: string): Promise<Recipient[]> {
  // La bienvenida también lleva el carnet.
  const qrEmail = {
    kind: { in: ["QR_CARD", "WELCOME"] },
    status: { in: ["SENT", "QUEUED"] },
  } satisfies Prisma.EmailLogWhereInput;
  const current = {
    suspended: false,
    memberships: { some: { status: "ACTIVE", endDate: { gt: new Date() } } },
  } satisfies Prisma.MemberWhereInput;

  const members = await prisma.member.findMany({
    where: {
      gymId,
      ...(audience === "RESEND"
        ? {
            ...current,
            emailLogs: {
              some: qrEmail,
              none: { ...qrEmail, createdAt: { gt: new Date(Date.now() - QR_RESEND_AFTER_MS) } },
            },
            attendances: { none: { method: "QR_KIOSK" as const } },
          }
        : { emailLogs: { none: qrEmail }, ...(audience === "ACTIVE" ? current : {}) }),
    },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      guardianEmail: true,
      emailLogs: { where: qrEmail, orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true } },
    },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
  });
  return members
    .sort((x, y) => (x.emailLogs[0]?.createdAt.getTime() ?? 0) - (y.emailLogs[0]?.createdAt.getTime() ?? 0))
    .map((m) => ({ id: m.id, firstName: m.firstName, lastName: m.lastName, email: recipientOf(m) ?? "" }))
    .filter((m) => isEmail(m.email));
}

/** Promociones: ALL, ACTIVE, EXPIRED o DISC:<id>. Nunca a quien se dio de baja. */
async function promotionAudience(gymId: string, audience: string): Promise<Recipient[]> {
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
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
  });
  const now = new Date();
  return members
    .filter((m) => {
      const latest = m.memberships[0];
      const current = Boolean(latest && latest.endDate >= now);
      if (audience === "ALL") return true;
      if (audience === "ACTIVE") return current;
      if (audience === "EXPIRED") return !current;
      if (!audience.startsWith("DISC:") || !current) return false;
      const disc = audience.slice(5);
      return (
        latest.plan.kind === "FREE_PASS" ||
        latest.disciplineId === disc ||
        latest.disciplines.some((d) => d.id === disc)
      );
    })
    .map((m) => ({ id: m.id, firstName: m.firstName, lastName: m.lastName, email: m.email!.trim() }))
    .filter((m) => isEmail(m.email));
}

/** A quiénes les corresponde un envío, en este momento. */
export function campaignAudience(gymId: string, kind: CampaignKind, audience: string) {
  return kind === "QR_CARD" ? qrAudience(gymId, audience) : promotionAudience(gymId, audience);
}

/** A quiénes les falta: el grupo menos los que ya recibieron este envío. Los que fallaron van al final. */
async function pendingRecipients(c: EmailCampaign) {
  const [members, logs] = await Promise.all([
    campaignAudience(c.gymId, c.kind as CampaignKind, c.audience),
    prisma.emailLog.findMany({ where: { campaignId: c.id }, select: { memberId: true, status: true } }),
  ]);
  const handled = new Set<string | null>();
  const failures = new Map<string | null, number>();
  for (const l of logs) {
    if (l.status === "FAILED") failures.set(l.memberId, (failures.get(l.memberId) ?? 0) + 1);
    else handled.add(l.memberId);
  }
  const failed = (id: string) => failures.get(id) ?? 0;
  return members
    .filter((m) => !handled.has(m.id) && failed(m.id) < MAX_ATTEMPTS)
    .sort((x, y) => failed(x.id) - failed(y.id));
}

function sendOne(gym: Gym, c: EmailCampaign, m: Recipient) {
  // Un mismo envío nunca le llega dos veces a nadie, aunque corran dos tandas a la vez.
  const dedupeKey = `camp:${c.id}:${m.id}`;
  if (c.kind === "QR_CARD") return sendQrCard(m.id, c.createdById, { intro: c.body, dedupeKey, campaignId: c.id });

  const vars: EmailVars = {
    ...gymVars(gym),
    nombre: m.firstName,
    apellido: m.lastName,
    nombre_completo: `${m.firstName} ${m.lastName}`,
  };
  const unsubscribeUrl = `${appUrl()}/baja/${unsubscribeToken(m.id)}`;
  return sendEmail({
    gym,
    kind: "PROMOTION",
    to: m.email,
    subject: renderText(c.subject, vars),
    text: `${renderText(c.body, vars)}\n\nPara no recibir más promociones: ${unsubscribeUrl}`,
    html: renderHtml(c.body, vars, {
      gymName: gym.name,
      footerExtra: `¿No querés recibir más promociones? <a href="${unsubscribeUrl}" style="color:#71717a">Darme de baja</a>. Los avisos de tu cuota siguen llegando.`,
    }),
    unsubscribeUrl,
    memberId: m.id,
    campaignId: c.id,
    dedupeKey,
    createdById: c.createdById,
  });
}

/** Queda lugar en la última hora. Se mira antes de cada correo: vale aunque corran dos tandas a la vez. */
async function underHourlyLimit(gymId: string) {
  if (emailMode() !== "live" || emailProvider() === "resend") return true;
  const lastHour = await prisma.emailLog.count({
    where: { gymId, campaignId: { not: null }, createdAt: { gt: new Date(Date.now() - 60 * 60_000) } },
  });
  return lastHour < PER_HOUR;
}

/** Manda la próxima tanda de los envíos en marcha, del más viejo al más nuevo. */
export async function runCampaigns(gym: Gym) {
  const started = Date.now();
  const result = { sent: 0, simulated: 0, failed: 0 };
  let failedInARow = 0;

  const campaigns = await prisma.emailCampaign.findMany({
    where: { gymId: gym.id, status: "ACTIVE" },
    orderBy: { createdAt: "asc" },
  });
  for (const c of campaigns) {
    for (const m of await pendingRecipients(c)) {
      if (Date.now() - started > TIME_BUDGET_MS || !(await underHourlyLimit(gym.id))) return result;
      // Pudo cancelarse desde el panel en medio de la tanda.
      const active = await prisma.emailCampaign.count({ where: { id: c.id, status: "ACTIVE" } });
      if (!active) break;

      const r = await sendOne(gym, c, m);
      if (r === "sent" || r === "simulated" || r === "failed") result[r]++;
      // Varios seguidos: casi seguro es Gmail (límite o contraseña), no el alumno.
      failedInARow = r === "failed" ? failedInARow + 1 : 0;
      if (failedInARow === 3) return result;
      if (r === "sent") await pauseBetweenEmails(PAUSE_MS);
    }
    if ((await pendingRecipients(c)).length === 0)
      await prisma.emailCampaign.updateMany({
        where: { id: c.id, status: "ACTIVE" },
        data: { status: "DONE", finishedAt: new Date() },
      });
  }
  return result;
}

/** Los últimos envíos con su avance, para el panel. */
export async function listCampaigns(gymId: string) {
  const campaigns = await prisma.emailCampaign.findMany({
    where: { gymId },
    orderBy: { createdAt: "desc" },
    take: 5,
  });
  return Promise.all(
    campaigns.map(async (c) => {
      const active = c.status === "ACTIVE";
      const [sent, simulated, pending, last] = await Promise.all([
        prisma.emailLog.count({ where: { campaignId: c.id, status: "SENT" } }),
        prisma.emailLog.count({ where: { campaignId: c.id, status: "SIMULATED" } }),
        active ? pendingRecipients(c).then((p) => p.length) : 0,
        active
          ? prisma.emailLog.findFirst({
              where: { campaignId: c.id, status: { in: ["SENT", "FAILED"] } },
              orderBy: { createdAt: "desc" },
              select: { error: true },
            })
          : null,
      ]);
      return { ...c, sent, simulated, pending, lastError: last?.error ?? null };
    }),
  );
}
