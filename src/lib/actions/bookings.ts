"use server";

import { revalidatePath } from "next/cache";

import { requireUser, STAFF_ROLES } from "../auth";
import { getGym } from "../gym";
import { prisma } from "../prisma";
import { memberStatus } from "../membership";
import {
  clearFailures,
  clientIp,
  isRateLimited,
  recordFailure,
  TOO_MANY_ATTEMPTS,
} from "../rate-limit";
import { normalizeDni } from "../utils";
import { done, fail, str, type ActionState } from "./types";

type Preconditions = {
  error?: string;
  gymId?: string;
  existing?: { id: string } | null;
};

async function bookingPreconditions(
  sessionId: string,
  memberId: string,
): Promise<Preconditions> {
  const gym = await getGym();

  const session = await prisma.classSession.findFirst({
    where: { id: sessionId, gymId: gym.id },
    include: {
      gymClass: true,
      _count: { select: { bookings: { where: { status: { not: "CANCELLED" } } } } },
    },
  });
  if (!session) return { error: "El turno no existe." };
  if (session.status === "CANCELLED") return { error: "El turno fue cancelado." };
  if (session.startsAt < new Date()) return { error: "El turno ya comenzó." };
  if (session._count.bookings >= session.capacity)
    return { error: "No quedan cupos en ese turno." };

  const existing = await prisma.booking.findUnique({
    where: { sessionId_memberId: { sessionId, memberId } },
  });
  if (existing && existing.status !== "CANCELLED")
    return { error: "El socio ya tiene reserva en ese turno." };

  return { existing, gymId: gym.id };
}

async function upsertBooking(
  gymId: string,
  sessionId: string,
  memberId: string,
  source: "ONLINE" | "FRONT_DESK",
  existingId?: string,
) {
  if (existingId) {
    await prisma.booking.update({
      where: { id: existingId },
      data: { status: "BOOKED", source },
    });
  } else {
    await prisma.booking.create({
      data: { gymId, sessionId, memberId, source, status: "BOOKED" },
    });
  }
}

/** Reserva desde el panel: recepción anota a un socio en un turno. */
export async function bookMemberAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  await requireUser(STAFF_ROLES);

  const sessionId = str(form, "sessionId");
  const memberId = str(form, "memberId");
  if (!memberId) return fail("Elegí un socio.");

  const pre = await bookingPreconditions(sessionId, memberId);
  if (pre.error) return fail(pre.error);

  await upsertBooking(pre.gymId!, sessionId, memberId, "FRONT_DESK", pre.existing?.id);

  const member = await prisma.member.findUnique({
    where: { id: memberId },
    include: { memberships: { orderBy: { endDate: "desc" }, take: 1 } },
  });
  const status = member
    ? memberStatus(member, member.memberships[0] ?? null)
    : "INACTIVE";

  revalidatePath("/admin/turnos");
  return done(
    status === "INACTIVE" || status === "SUSPENDED"
      ? "Reserva anotada, pero el socio no tiene la cuota al día."
      : "Reserva anotada.",
  );
}

/** Reserva pública: el socio se anota con su DNI desde el sitio. */
export async function bookByDniAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const gym = await getGym();
  const dni = normalizeDni(str(form, "dni"));
  const sessionId = str(form, "sessionId");

  const ip = await clientIp();
  const { limited } = await isRateLimited("booking", ip);
  if (limited) return fail(TOO_MANY_ATTEMPTS);

  if (dni.length < 6) return fail("Ingresá un DNI válido.");

  const member = await prisma.member.findUnique({
    where: { gymId_dni: { gymId: gym.id, dni } },
    include: { memberships: { orderBy: { endDate: "desc" }, take: 1 } },
  });
  if (!member) {
    await recordFailure("booking", ip);
    return fail("No encontramos ese DNI. Acercate a recepción para asociarte.");
  }
  await clearFailures("booking", ip);

  const status = memberStatus(member, member.memberships[0] ?? null);
  if (status === "SUSPENDED") return fail("Tu cuenta está suspendida. Consultá en recepción.");
  if (status === "INACTIVE")
    return fail("Tu cuota está vencida. Renovala en recepción para reservar.");

  const pre = await bookingPreconditions(sessionId, member.id);
  if (pre.error) return fail(pre.error);

  await upsertBooking(gym.id, sessionId, member.id, "ONLINE", pre.existing?.id);

  revalidatePath("/clases");
  revalidatePath("/admin/turnos");
  return done(`Listo ${member.firstName}, tu lugar quedó reservado.`);
}

export async function cancelBookingAction(form: FormData) {
  const id = str(form, "id");
  const booking = await prisma.booking.findUnique({ where: { id } });
  if (!booking) return;

  await prisma.booking.update({ where: { id }, data: { status: "CANCELLED" } });
  revalidatePath("/admin/turnos");
  revalidatePath("/clases");
}

/** Marca presente/ausente a un reservante desde la lista del turno. */
export async function setBookingStatusAction(form: FormData) {
  const user = await requireUser(STAFF_ROLES);
  const id = str(form, "id");
  const status = str(form, "status") as "ATTENDED" | "NO_SHOW" | "BOOKED";

  const booking = await prisma.booking.findUnique({
    where: { id },
    include: { session: true },
  });
  if (!booking) return;

  await prisma.booking.update({ where: { id }, data: { status } });

  if (status === "ATTENDED") {
    const already = await prisma.attendance.findFirst({
      where: { memberId: booking.memberId, sessionId: booking.sessionId },
    });
    if (!already) {
      await prisma.attendance.create({
        data: {
          gymId: booking.gymId,
          memberId: booking.memberId,
          sessionId: booking.sessionId,
          method: "FRONT_DESK",
          checkedInAt: new Date(),
        },
      });
    }
  }

  void user;
  revalidatePath("/admin/turnos");
  revalidatePath("/admin/asistencias");
}
