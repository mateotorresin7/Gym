import { ScheduleBoard, type PublicSession } from "@/components/schedule-board";
import { listClasses, upcomingSessions } from "@/lib/queries";

export const dynamic = "force-dynamic";

export const metadata = { title: "Horarios y reservas" };

export default async function ClasesPage() {
  const [sessions, classes] = await Promise.all([
    upcomingSessions(14),
    listClasses(true),
  ]);

  const data: PublicSession[] = sessions
    .filter((s) => s.status === "SCHEDULED")
    .map((s) => ({
      id: s.id,
      classId: s.classId,
      name: s.gymClass.name,
      discipline: s.gymClass.discipline.name,
      color: s.gymClass.color,
      room: s.gymClass.room,
      level: s.gymClass.level,
      trainer: s.trainer?.name ?? null,
      startsAt: s.startsAt.toISOString(),
      endsAt: s.endsAt.toISOString(),
      capacity: s.capacity,
      booked: s._count.bookings,
    }));

  return (
    <div className="container-page py-14">
      <p className="label">Agenda semanal</p>
      <h1 className="text-4xl font-black tracking-tight text-white uppercase">
        Horarios y reservas
      </h1>
      <p className="mt-3 max-w-2xl text-sm text-ink-400">
        Elegí el día, mirá los cupos disponibles y reservá con tu número de DNI. Si
        no podés asistir, avisá en recepción para liberar tu lugar.
      </p>

      <ScheduleBoard
        sessions={data}
        classes={classes.map((c) => ({ id: c.id, name: c.name, color: c.color }))}
      />
    </div>
  );
}
