import Link from "next/link";

import { NewSessionForm } from "@/components/new-session-form";
import {
  SessionBoard,
  type BoardSession,
  type MemberOption,
} from "@/components/session-board";
import { Card, CardHeader } from "@/components/ui";
import { requireUser, STAFF_ROLES } from "@/lib/auth";
import { listClasses, listMembers, listStaff, sessionsOfDay } from "@/lib/queries";
import { dniText, addDays, formatLongDate, toDateInput } from "@/lib/utils";

export const dynamic = "force-dynamic";

const BOOKING_LABEL: Record<string, string> = {
  BOOKED: "reservado",
  ATTENDED: "presente",
  NO_SHOW: "ausente",
  CANCELLED: "cancelado",
};

export default async function TurnosPage({
  searchParams,
}: {
  searchParams: Promise<{ d?: string }>;
}) {
  const user = await requireUser(STAFF_ROLES);
  const params = await searchParams;

  const date = params.d ? new Date(`${params.d}T12:00:00`) : new Date();
  const valid = Number.isNaN(date.getTime()) ? new Date() : date;

  const [sessions, members, classes, staff] = await Promise.all([
    sessionsOfDay(valid),
    listMembers(),
    listClasses(true),
    listStaff(),
  ]);
  const trainers = staff
    .filter((u) => u.active && (u.role === "TRAINER" || u.role === "OWNER"))
    .map((u) => ({ id: u.id, name: u.name }));

  const board: BoardSession[] = sessions.map((s) => ({
    id: s.id,
    name: s.gymClass.name,
    color: s.gymClass.color,
    room: s.gymClass.room,
    trainer: s.trainer?.name ?? null,
    trainerId: s.trainerId,
    trials: s.trials.map((t) => ({
      id: t.id,
      name: `${t.firstName} ${t.lastName}`,
      status: t.status === "ATTENDED" || t.status === "CONVERTED" ? "vino" : t.status === "NO_SHOW" ? "no vino" : "agendado",
    })),
    startsAt: s.startsAt.toISOString(),
    endsAt: s.endsAt.toISOString(),
    capacity: s.capacity,
    cancelled: s.status === "CANCELLED",
    bookings: s.bookings.map((b) => ({
      id: b.id,
      memberId: b.memberId,
      memberName: `${b.member.lastName}, ${b.member.firstName}`,
      dni: b.member.dni,
      status: b.status,
      source: b.source,
      statusLabel: BOOKING_LABEL[b.status],
    })),
  }));

  const memberOptions: MemberOption[] = members.map((m) => ({
    id: m.id,
    label: `${m.lastName}, ${m.firstName} — ${dniText(m.dni)}`,
  }));

  const prev = toDateInput(addDays(valid, -1));
  const next = toDateInput(addDays(valid, 1));
  const todayStr = toDateInput(new Date());
  const current = toDateInput(valid);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-white uppercase">
            Turnos
          </h1>
          <p className="text-sm text-ink-400 capitalize">{formatLongDate(valid)}</p>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <Link
            href={`/admin/turnos?d=${prev}`}
            className="grid size-11 place-items-center rounded-lg border border-ink-700 text-sm text-ink-300 hover:text-white sm:size-auto sm:px-3 sm:py-2"
          >
            ←
          </Link>
          <Link
            href={`/admin/turnos?d=${todayStr}`}
            className={
              current === todayStr
                ? "grid h-11 place-items-center rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white sm:h-auto sm:px-3 sm:py-2"
                : "grid h-11 place-items-center rounded-lg border border-ink-700 px-4 text-sm text-ink-300 hover:text-white sm:h-auto sm:px-3 sm:py-2"
            }
          >
            Hoy
          </Link>
          <Link
            href={`/admin/turnos?d=${next}`}
            className="grid size-11 place-items-center rounded-lg border border-ink-700 text-sm text-ink-300 hover:text-white sm:size-auto sm:px-3 sm:py-2"
          >
            →
          </Link>
          <form className="flex min-w-0 flex-1 items-center gap-2 sm:ml-2 sm:flex-none">
            <input
              type="date"
              name="d"
              defaultValue={current}
              className="input-base min-w-0 flex-1 sm:flex-none"
            />
            <button
              type="submit"
              className="h-11 shrink-0 rounded-lg bg-ink-800 px-4 text-sm font-semibold text-white hover:bg-ink-700 sm:h-auto sm:px-3 sm:py-2"
            >
              Ir
            </button>
          </form>
        </div>
      </div>

      <SessionBoard
        sessions={board}
        members={memberOptions}
        canManage={user.role === "OWNER" || user.role === "ADMIN"}
        trainers={trainers}
      />

      {(user.role === "OWNER" || user.role === "ADMIN") && classes.length > 0 && (
        <Card>
          <CardHeader
            title="Agregar un turno suelto"
            description="Para clases especiales o recuperos fuera de la grilla habitual."
          />
          <NewSessionForm
            classes={classes.map((c) => ({
              id: c.id,
              name: c.name,
              capacity: c.capacity,
            }))}
            date={current}
          />
        </Card>
      )}
    </div>
  );
}
