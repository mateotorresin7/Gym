import "server-only";

import { memberDebt } from "./debt";
import { emailProvider, eventTemplate, pauseBetweenEmails, recipientOf, sendTemplate } from "./email";
import { withIntro } from "./email-render";
import { PAYMENT_METHOD_LABEL } from "./expenses";
import { prisma } from "./prisma";
import { membershipLabel } from "./plans";
import { formatDate, formatMoney } from "./utils";

/**
 * Correos de evento. Nunca interrumpen la operación que los dispara: si algo
 * falla queda registrado en el log de correos y listo.
 */

async function gymOf(gymId: string) {
  return prisma.gym.findUniqueOrThrow({ where: { id: gymId } });
}

const memberInclude = {
  memberships: {
    where: { status: { not: "CANCELLED" as const } },
    orderBy: { endDate: "desc" as const },
    take: 1,
    include: { plan: true, discipline: true, disciplines: true },
  },
};

function baseVars(m: { firstName: string; lastName: string; dni: string | null }) {
  return {
    nombre: m.firstName,
    apellido: m.lastName,
    nombre_completo: `${m.firstName} ${m.lastName}`,
    dni: m.dni ?? undefined,
  };
}

/** Bienvenida al dar de alta (incluye plan, vencimiento y carnet QR). */
export async function notifyWelcome(memberId: string, createdById?: string | null) {
  const member = await prisma.member.findUnique({ where: { id: memberId }, include: memberInclude });
  if (!member) return;
  const template = await eventTemplate(member.gymId, "WELCOME");
  if (!template?.enabled) return;
  const latest = member.memberships[0];
  return sendTemplate({
    gym: await gymOf(member.gymId),
    template,
    member,
    vars: {
      ...baseVars(member),
      plan: latest ? (membershipLabel(latest) ?? undefined) : undefined,
      vencimiento: latest ? formatDate(latest.endDate) : undefined,
    },
    dedupeKey: `welcome:${member.id}`,
    createdById,
  });
}

/**
 * Envío del carnet QR. Desde la ficha no tiene límite; el envío general pasa
 * `dedupeKey` para que dos clics a la vez no lo manden dos veces.
 */
export async function sendQrCard(
  memberId: string,
  createdById: string,
  opts: { intro?: string; dedupeKey?: string } = {},
) {
  const member = await prisma.member.findUnique({ where: { id: memberId } });
  if (!member) return "no-email" as const;
  const template = await eventTemplate(member.gymId, "QR_CARD");
  if (!template) return "no-email" as const;
  return sendTemplate({
    gym: await gymOf(member.gymId),
    template: { ...template, body: withIntro(template.body, opts.intro) },
    member,
    vars: baseVars(member),
    dedupeKey: opts.dedupeKey,
    createdById,
  });
}

export type QrAudience = "ALL" | "ACTIVE" | "RESEND";

/** No se le reenvía a quien lo recibió hace menos de esto. */
const QR_RESEND_AFTER_MS = 12 * 60 * 60_000;

/**
 * A quiénes les falta el carnet. ALL y ACTIVE: alumnos con email (propio o del
 * tutor) a los que nunca se les mandó. RESEND: se les mandó pero todavía no lo
 * usaron en el kiosco, por si no les llegó; primero el que espera hace más.
 */
export async function membersWithoutQrEmail(gymId: string, audience: QrAudience) {
  // La bienvenida también lleva el carnet.
  const qrEmail = { kind: { in: ["QR_CARD" as const, "WELCOME" as const] }, status: { in: ["SENT" as const, "QUEUED" as const] } };
  const current = {
    suspended: false,
    memberships: { some: { status: "ACTIVE" as const, endDate: { gt: new Date() } } },
  };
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
      email: true,
      guardianEmail: true,
      emailLogs: { where: qrEmail, orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true } },
    },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
  });
  return members
    .filter((m) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientOf(m) ?? ""))
    .sort((x, y) => (x.emailLogs[0]?.createdAt.getTime() ?? 0) - (y.emailLogs[0]?.createdAt.getTime() ?? 0));
}

/** Corta antes del límite de 300 s de la página: lo que falte sale al repetir. */
const QR_TIME_BUDGET_MS = 240_000;
/** Por Gmail: de a uno, con pausa, y hasta esta cantidad por hora. */
export const QR_PER_HOUR = 20;
const QR_PAUSE_MS = 8_000;

/** Manda el carnet a los que falten, en tandas. Se puede repetir. */
export async function sendPendingQrCards(opts: {
  gymId: string;
  audience: QrAudience;
  intro?: string;
  createdById: string;
}) {
  const started = Date.now();
  const pending = await membersWithoutQrEmail(opts.gymId, opts.audience);
  const result = { sent: 0, simulated: 0, failed: 0, remaining: 0, hourlyLimit: false };

  let limit = pending.length;
  if (emailProvider() !== "resend") {
    // Sólo los envíos generales llevan la clave "qr:"; los de la ficha no cuentan.
    const lastHour = await prisma.emailLog.count({
      where: {
        gymId: opts.gymId,
        kind: "QR_CARD",
        dedupeKey: { startsWith: "qr:" },
        createdAt: { gt: new Date(started - 60 * 60_000) },
      },
    });
    limit = Math.max(0, QR_PER_HOUR - lastHour);
  }

  let done = 0;
  let failedInARow = 0;
  while (done < pending.length && done < limit && Date.now() - started < QR_TIME_BUDGET_MS) {
    const m = pending[done];
    const previous = m.emailLogs[0]?.createdAt.getTime();
    const r = await sendQrCard(m.id, opts.createdById, {
      intro: opts.intro,
      // Al reenviar, la clave incluye el envío anterior: dos clics a la vez no duplican.
      dedupeKey: previous ? `qr:${m.id}:${previous}` : `qr:${m.id}`,
    });
    done++;
    if (r === "sent") result.sent++;
    else if (r === "simulated") result.simulated++;
    else if (r === "failed") result.failed++;
    // Varios seguidos: casi seguro es Gmail (límite o contraseña), no el alumno.
    failedInARow = r === "failed" ? failedInARow + 1 : 0;
    if (failedInARow === 3) break;
    if (r === "sent" && done < pending.length && done < limit) await pauseBetweenEmails(QR_PAUSE_MS);
  }
  result.remaining = pending.length - done;
  result.hourlyLimit = result.remaining > 0 && done >= limit;
  return result;
}

/** Confirmación de un pago registrado (en recepción o por link). */
export async function notifyPayment(paymentId: string, createdById?: string | null) {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    include: {
      member: { include: memberInclude },
      membership: { include: { plan: true, discipline: true, disciplines: true } },
    },
  });
  // Sin alumno (venta de mostrador) no hay a quién avisar.
  if (!payment?.member || !payment.memberId) return;
  const template = await eventTemplate(payment.gymId, "PAYMENT_RECEIVED");
  if (!template?.enabled) return;

  const latest = payment.member.memberships[0];
  const debt = await memberDebt(payment.gymId, payment.memberId);
  return sendTemplate({
    gym: await gymOf(payment.gymId),
    template,
    member: payment.member,
    vars: {
      ...baseVars(payment.member),
      monto: formatMoney(payment.amount),
      fecha_pago: formatDate(payment.paidAt),
      medio_pago: PAYMENT_METHOD_LABEL[payment.method] ?? payment.method,
      plan: payment.membership ? (membershipLabel(payment.membership) ?? undefined) : undefined,
      vencimiento: latest && latest.endDate > new Date() ? formatDate(latest.endDate) : undefined,
      deuda: debt.total > 0 ? formatMoney(debt.total) : undefined,
    },
    dedupeKey: `payment:${payment.id}`,
    createdById,
  });
}
