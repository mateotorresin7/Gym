"use server";

import { revalidatePath } from "next/cache";

import { requireUser, STAFF_ROLES } from "../auth";
import { memberDebt } from "../debt";
import { getGym } from "../gym";
import { prisma } from "../prisma";
import { checkInMessage, memberStatus, overdueDays, type MemberStatus } from "../membership";
import { membershipLabel } from "../plans";
import {
  clearFailures,
  clientIp,
  isRateLimited,
  recordFailure,
  TOO_MANY_ATTEMPTS,
} from "../rate-limit";
import { calendarDaysUntil, normalizeDni } from "../utils";
import { str } from "./types";

export type CheckInResult = {
  ok: boolean;
  status?: MemberStatus;
  title: string;
  detail: string;
  memberName?: string;
  photoUrl?: string | null;
  planLabel?: string;
  endDate?: string;
  /** Días que faltan para el vencimiento (negativo = días de atraso). */
  daysLeft?: number;
  /** Días de atraso, por la cuota o por la deuda. */
  overdueDays?: number | null;
  /** Saldo pendiente (cuotas y cargos). Sin valor = no debe nada. */
  debt?: number;
  className?: string;
  /** Marca de tiempo para que el kiosco reinicie el cartel en cada intento. */
  at?: number;
} | null;

/** Ventana alrededor del horario de una clase en la que el check-in la asocia. */
const CLASS_WINDOW_MIN = 45;

/**
 * Registra la asistencia de un alumno identificado por QR o por DNI (kiosco
 * de recepción). La disciplina autorizada se toma siempre de la membresía
 * vigente: el kiosco nunca pregunta cuál, para que Pase Libre nunca quede
 * atribuido a una disciplina que en realidad no se registró.
 */
type IdentifiedMember = Awaited<ReturnType<typeof findMemberByDni>>;

async function checkIn(
  identify: () => Promise<{
    member: IdentifiedMember | null;
    method: "QR_KIOSK" | "DNI_KIOSK";
  }>,
): Promise<CheckInResult> {
  const gym = await getGym();
  const now = new Date();

  const ip = await clientIp();
  const { limited } = await isRateLimited("checkin", ip);
  if (limited) {
    return { ok: false, title: "Demasiados intentos", detail: TOO_MANY_ATTEMPTS, at: Date.now() };
  }

  const { member, method } = await identify();

  if (!member) {
    await recordFailure("checkin", ip);
    return {
      ok: false,
      title: method === "QR_KIOSK" ? "QR no reconocido" : "DNI no registrado",
      detail: "Acercate a recepción para asociarte.",
      at: Date.now(),
    };
  }

  await clearFailures("checkin", ip);

  const current = member.memberships[0] ?? null;
  const status = memberStatus(member, current);
  const label = membershipLabel(current);
  const daysLeft = current ? calendarDaysUntil(current.endDate) : undefined;
  const { total, since } = await memberDebt(gym.id, member.id);
  const debt = total || undefined;
  const late = overdueDays(current, since);
  const photoUrl = member.photo
    ? `data:${member.photo.mime};base64,${Buffer.from(member.photo.data).toString("base64")}`
    : member.photoUrl;

  // Con deuda figura vencido, pero el ingreso se decide sólo por la cuota.
  const shownStatus = memberStatus(member, current, debt);
  const overdueAllowed = status === "INACTIVE" && gym.allowOverdueCheckIn;
  const message = checkInMessage(status, current?.endDate);

  if (!message.ok && !overdueAllowed) {
    return {
      ok: false,
      status: shownStatus,
      title: message.title,
      detail: message.detail,
      memberName: `${member.firstName} ${member.lastName}`,
      photoUrl,
      planLabel: label ?? undefined,
      endDate: current ? current.endDate.toISOString() : undefined,
      daysLeft,
      overdueDays: late,
      debt,
      at: Date.now(),
    };
  }

  // Evita duplicados si alguien escanea o tipea dos veces seguidas.
  const recent = await prisma.attendance.findFirst({
    where: {
      memberId: member.id,
      checkedInAt: { gte: new Date(now.getTime() - 60 * 60_000) },
    },
  });

  const window = CLASS_WINDOW_MIN * 60_000;
  const booking = await prisma.booking.findFirst({
    where: {
      memberId: member.id,
      status: { in: ["BOOKED", "ATTENDED"] },
      session: {
        status: "SCHEDULED",
        startsAt: {
          gte: new Date(now.getTime() - window),
          lte: new Date(now.getTime() + window),
        },
      },
    },
    include: { session: { include: { gymClass: true } } },
    orderBy: { session: { startsAt: "asc" } },
  });

  if (!recent) {
    await prisma.attendance.create({
      data: {
        gymId: gym.id,
        memberId: member.id,
        sessionId: booking?.sessionId ?? null,
        disciplineId: current?.disciplineId ?? null,
        planName: label,
        method,
        checkedInAt: now,
      },
    });
  }

  if (booking && booking.status === "BOOKED") {
    await prisma.booking.update({ where: { id: booking.id }, data: { status: "ATTENDED" } });
  }

  revalidatePath("/admin/asistencias");
  revalidatePath("/admin");

  return {
    ok: true,
    status: shownStatus,
    title: `¡Hola, ${member.firstName}!`,
    detail: recent
      ? "Tu asistencia de hoy ya estaba registrada."
      : overdueAllowed
        ? "Asistencia registrada. Tu cuota está vencida: pasá por recepción."
        : debt
          ? "Asistencia registrada. Figurás vencido por un saldo pendiente: pasá por recepción."
          : status === "EXPIRING"
            ? "Asistencia registrada. Tu cuota está por vencer: renovala en recepción."
            : "Asistencia registrada. ¡A entrenar!",
    memberName: `${member.firstName} ${member.lastName}`,
    photoUrl,
    planLabel: label ?? undefined,
    endDate: current ? current.endDate.toISOString() : undefined,
    daysLeft,
    overdueDays: late,
    debt,
    className: booking?.session.gymClass.name,
    at: Date.now(),
  };
}

const memberWithMembership = {
  memberships: {
    orderBy: { endDate: "desc" as const },
    take: 1,
    include: { plan: true, discipline: true, disciplines: { select: { name: true } } },
  },
  photo: true,
};

async function findMemberByDni(gymId: string, dni: string) {
  return prisma.member.findUnique({
    where: { gymId_dni: { gymId, dni } },
    include: memberWithMembership,
  });
}

async function findMemberByQr(qrToken: string) {
  return prisma.member.findUnique({
    where: { qrToken },
    include: memberWithMembership,
  });
}

export async function checkInAction(
  _prev: CheckInResult,
  form: FormData,
): Promise<CheckInResult> {
  return checkIn(async () => {
    const gym = await getGym();
    const dni = normalizeDni(str(form, "dni"));
    if (dni.length < 6) {
      return { member: null, method: "DNI_KIOSK" as const };
    }
    const member = await findMemberByDni(gym.id, dni);
    return { member, method: "DNI_KIOSK" as const };
  });
}

export async function checkInByQrAction(
  _prev: CheckInResult,
  form: FormData,
): Promise<CheckInResult> {
  return checkIn(async () => {
    const token = str(form, "qrToken");
    if (!token) return { member: null, method: "QR_KIOSK" as const };
    const member = await findMemberByQr(token);
    return { member, method: "QR_KIOSK" as const };
  });
}

/** Asistencia cargada a mano desde el panel. */
export async function manualAttendanceAction(form: FormData) {
  await requireUser(STAFF_ROLES);
  const gym = await getGym();
  const memberId = str(form, "memberId");
  if (!memberId) return;

  const current = await prisma.membership.findFirst({
    where: { memberId, status: "ACTIVE", endDate: { gt: new Date() } },
    orderBy: { endDate: "desc" },
    include: { plan: true, discipline: true, disciplines: { select: { name: true } } },
  });

  await prisma.attendance.create({
    data: {
      gymId: gym.id,
      memberId,
      disciplineId: current?.disciplineId ?? null,
      planName: membershipLabel(current),
      method: "FRONT_DESK",
    },
  });

  revalidatePath("/admin/asistencias");
  revalidatePath(`/admin/socios/${memberId}`);
}

export async function deleteAttendanceAction(form: FormData) {
  await requireUser(STAFF_ROLES);
  const id = str(form, "id");
  await prisma.attendance.delete({ where: { id } });
  revalidatePath("/admin/asistencias");
}
