import "server-only";

import { ensureEmailTemplates, pauseBetweenEmails, recipientOf, sendTemplate, type SendResult } from "./email";
import type { Gym } from "./gym";
import { runLeadFollowups } from "./leads";
import { renewalLinkForReminder, linkUrl } from "./payment-links";
import { membershipLabel } from "./plans";
import { prisma } from "./prisma";
import { calendarDaysUntil, formatDate, formatMoney, toDateInput, toNumber } from "./utils";

/**
 * Avisos automáticos del día. Se corre una vez por día (cron) y también se
 * puede disparar a mano desde el panel: es idempotente, cada aviso tiene una
 * clave única y nunca sale dos veces.
 *
 * Si un día no corrió, al día siguiente se pone al día: cada aviso se acepta
 * hasta CATCH_UP_DAYS después de su fecha ideal.
 */
const CATCH_UP_DAYS = 2;

/**
 * Pausa entre avisos. Pasado PACED_MS el resto sale sin esperar: es preferible
 * a que la función corte a los 300 s y queden avisos sin mandar.
 */
const PAUSE_MS = 4_000;
const PACED_MS = 180_000;

export type RunSummary = {
  sent: number;
  simulated: number;
  failed: number;
  noEmail: number;
  details: { template: string; member: string; result: string }[];
};

export async function runEmailAutomations(gym: Gym, today = new Date()): Promise<RunSummary> {
  await ensureEmailTemplates(gym.id);
  const templates = await prisma.emailTemplate.findMany({
    where: { gymId: gym.id, enabled: true, kind: { in: ["DUE_REMINDER", "INACTIVITY"] } },
  });

  const summary: RunSummary = { sent: 0, simulated: 0, failed: 0, noEmail: 0, details: [] };
  const started = Date.now();
  const tally = async (template: string, member: string, r: SendResult | "no-email") => {
    if (r === "duplicate") return;
    if (r === "sent") summary.sent++;
    else if (r === "simulated") summary.simulated++;
    else if (r === "failed") summary.failed++;
    else summary.noEmail++;
    summary.details.push({ template, member, result: r });
    if (r === "sent" && Date.now() - started < PACED_MS) await pauseBetweenEmails(PAUSE_MS);
  };

  // Seguimiento de clases de prueba (interesados que vinieron y no se inscribieron).
  for (const f of await runLeadFollowups(gym, today)) {
    await tally("Seguimiento de la clase de prueba", f.lead, f.result as SendResult | "no-email");
  }

  const due = templates.filter((t) => t.kind === "DUE_REMINDER");
  const inactivity = templates.filter((t) => t.kind === "INACTIVITY");
  if (!due.length && !inactivity.length) return summary;

  // Última cuota de cada alumno no suspendido (si renovó, la nueva es la que cuenta).
  const latest = await prisma.membership.findMany({
    where: { gymId: gym.id, status: { not: "CANCELLED" }, member: { suspended: false } },
    orderBy: [{ memberId: "asc" }, { endDate: "desc" }],
    distinct: ["memberId"],
    include: {
      plan: true,
      discipline: true,
      disciplines: true,
      member: true,
    },
  });

  // -------------------------------------------- Avisos de vencimiento
  const offsets = [...new Set(due.map((t) => t.days ?? 0))].sort((a, b) => a - b);
  for (const t of due) {
    const offset = t.days ?? 0; // -7 = 7 días antes
    // Hasta cuándo se acepta ponerse al día sin que el texto quede mal: el de
    // "vence hoy" sólo ese día, uno "antes" nunca después del vencimiento, y
    // ninguno se pisa con el aviso siguiente.
    const next = offsets.find((o) => o > offset);
    let lastDay = offset + CATCH_UP_DAYS;
    if (offset < 0) lastDay = Math.min(lastDay, -1);
    if (offset === 0) lastDay = 0;
    if (next !== undefined) lastDay = Math.min(lastDay, next - 1);

    for (const m of latest) {
      // En un plan familiar avisa al titular (el que paga), no a cada integrante.
      if (m.groupId && toNumber(m.price) === 0) continue;
      const relative = -calendarDaysUntil(m.endDate, today); // días desde el vencimiento
      if (relative < offset || relative > lastDay) continue;
      if (!recipientOf(m.member)) {
        await tally(t.name, `${m.member.firstName} ${m.member.lastName}`, "no-email");
        continue;
      }

      const wantsLink = /\{\{\s*[#^]?\s*link_pago\s*\}\}/.test(t.body);
      const link = wantsLink ? await renewalLinkForReminder(gym, m.memberId) : null;
      const daysLeft = calendarDaysUntil(m.endDate, today);

      const r = await sendTemplate({
        gym,
        template: t,
        member: m.member,
        vars: {
          nombre: m.member.firstName,
          apellido: m.member.lastName,
          nombre_completo: `${m.member.firstName} ${m.member.lastName}`,
          dni: m.member.dni ?? undefined,
          plan: membershipLabel(m) ?? m.plan.name,
          vencimiento: formatDate(m.endDate),
          dias: String(Math.abs(daysLeft)),
          monto: link ? formatMoney(link.amount) : formatMoney(m.plan.price),
          link_pago: link ? linkUrl(link.token) : undefined,
        },
        dedupeKey: `due:${t.id}:${m.id}`,
      });
      await tally(t.name, `${m.member.firstName} ${m.member.lastName}`, r);
    }
  }

  // ------------------------------------------------- Días sin asistir
  if (inactivity.length) {
    const active = latest.filter((m) => calendarDaysUntil(m.endDate, today) >= 0);
    const last = await prisma.attendance.groupBy({
      by: ["memberId"],
      where: { gymId: gym.id, memberId: { in: active.map((m) => m.memberId) } },
      _max: { checkedInAt: true },
    });
    const lastByMember = new Map(last.map((l) => [l.memberId, l._max.checkedInAt]));

    for (const t of inactivity) {
      const n = t.days ?? 7;
      for (const m of active) {
        // Desde cuándo se cuenta: última asistencia, o el alta / inicio de la
        // cuota si nunca vino (lo más reciente).
        const refs = [lastByMember.get(m.memberId), m.member.joinedAt, m.startDate <= today ? m.startDate : null]
          .filter((d): d is Date => Boolean(d))
          .sort((a, b) => b.getTime() - a.getTime());
        const since = -calendarDaysUntil(refs[0], today);
        if (since < n || since > n + CATCH_UP_DAYS) continue;
        if (!recipientOf(m.member)) {
          await tally(t.name, `${m.member.firstName} ${m.member.lastName}`, "no-email");
          continue;
        }

        const r = await sendTemplate({
          gym,
          template: t,
          member: m.member,
          vars: {
            nombre: m.member.firstName,
            apellido: m.member.lastName,
            nombre_completo: `${m.member.firstName} ${m.member.lastName}`,
            dni: m.member.dni ?? undefined,
            plan: membershipLabel(m) ?? m.plan.name,
            vencimiento: formatDate(m.endDate),
            dias_sin_venir: String(since),
          },
          // Una vez por racha: si vuelve y deja de venir otra vez, puede salir de nuevo.
          dedupeKey: `inactive:${t.id}:${m.memberId}:${toDateInput(refs[0])}`,
        });
        await tally(t.name, `${m.member.firstName} ${m.member.lastName}`, r);
      }
    }
  }

  return summary;
}
