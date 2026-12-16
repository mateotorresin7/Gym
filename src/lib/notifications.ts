import "server-only";

import { memberDebt } from "./debt";
import { emailMode, eventTemplate, recipientOf, sendTemplate } from "./email";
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

export type QrAudience = "ALL" | "ACTIVE";

/** Alumnos con email (propio o del tutor) que todavía no recibieron su QR. */
export async function membersWithoutQrEmail(gymId: string, audience: QrAudience) {
  const members = await prisma.member.findMany({
    where: {
      gymId,
      // La bienvenida también lleva el carnet.
      emailLogs: { none: { kind: { in: ["QR_CARD", "WELCOME"] }, status: { in: ["SENT", "QUEUED"] } } },
      ...(audience === "ACTIVE"
        ? { suspended: false, memberships: { some: { status: "ACTIVE" as const, endDate: { gt: new Date() } } } }
        : {}),
    },
    select: { id: true, email: true, guardianEmail: true },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
  });
  return members.filter((m) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientOf(m) ?? ""));
}

/** Corta antes del límite de 300 s de la página: lo que falte sale al repetir. */
const QR_TIME_BUDGET_MS = 240_000;

/** Manda el carnet a todos los que todavía no lo recibieron. Se puede repetir. */
export async function sendPendingQrCards(opts: {
  gymId: string;
  audience: QrAudience;
  intro?: string;
  createdById: string;
}) {
  const started = Date.now();
  const pending = await membersWithoutQrEmail(opts.gymId, opts.audience);
  const result = { sent: 0, simulated: 0, failed: 0, remaining: 0 };
  let done = 0;
  while (done < pending.length && Date.now() - started < QR_TIME_BUDGET_MS) {
    const chunk = pending.slice(done, done + 3);
    const results = await Promise.all(
      chunk.map((m) =>
        sendQrCard(m.id, opts.createdById, { intro: opts.intro, dedupeKey: `qr:${m.id}` }),
      ),
    );
    done += chunk.length;
    for (const r of results) {
      if (r === "sent") result.sent++;
      else if (r === "simulated") result.simulated++;
      else if (r === "failed") result.failed++;
    }
    // Todo el grupo falló: casi seguro es Gmail (límite o contraseña), no el alumno.
    if (emailMode() === "live" && results.every((r) => r === "failed")) break;
  }
  result.remaining = pending.length - done;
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
