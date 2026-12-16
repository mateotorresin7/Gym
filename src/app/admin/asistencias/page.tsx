import Link from "next/link";

import {
  Button,
  Card,
  CardHeader,
  DesktopTable,
  EmptyState,
  MobileItem,
  MobileItemTop,
  MobileList,
  MobileMeta,
  Select,
  Table,
  Td,
  Th,
} from "@/components/ui";
import { deleteAttendanceAction, manualAttendanceAction } from "@/lib/actions/attendance";
import { requireUser, STAFF_ROLES } from "@/lib/auth";
import type { CheckInMethod } from "@prisma/client";

import { listAttendances, listDisciplines, listMembers } from "@/lib/queries";
import { dniText, addDays, formatLongDate, formatTime, toDateInput } from "@/lib/utils";

export const dynamic = "force-dynamic";

const METHOD_LABEL: Record<string, string> = {
  QR_KIOSK: "QR",
  DNI_KIOSK: "DNI",
  FRONT_DESK: "Recepción",
};

export default async function AsistenciasPage({
  searchParams,
}: {
  searchParams: Promise<{ d?: string; disciplina?: string; metodo?: string }>;
}) {
  const user = await requireUser(STAFF_ROLES);
  const params = await searchParams;
  const parsed = params.d ? new Date(`${params.d}T12:00:00`) : new Date();
  const date = Number.isNaN(parsed.getTime()) ? new Date() : parsed;

  const [attendances, members, disciplines] = await Promise.all([
    listAttendances(date, {
      disciplineId: params.disciplina || undefined,
      method: (params.metodo as CheckInMethod | undefined) || undefined,
    }),
    listMembers(),
    listDisciplines(),
  ]);

  const current = toDateInput(date);
  const byMethod = (m: string) => attendances.filter((a) => a.method === m).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-white uppercase">
            Asistencias
          </h1>
          <p className="text-sm text-ink-400 capitalize">
            {formatLongDate(date)} · {attendances.length} registros ({byMethod("QR_KIOSK")} QR,{" "}
            {byMethod("DNI_KIOSK")} DNI, {byMethod("FRONT_DESK")} recepción)
          </p>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <Link
            href={`/admin/asistencias?d=${toDateInput(addDays(date, -1))}`}
            className="grid size-11 place-items-center rounded-lg border border-ink-700 text-sm text-ink-300 hover:text-white sm:size-auto sm:px-3 sm:py-2"
          >
            ←
          </Link>
          <Link
            href="/admin/asistencias"
            className="grid h-11 place-items-center rounded-lg border border-ink-700 px-4 text-sm text-ink-300 hover:text-white sm:h-auto sm:px-3 sm:py-2"
          >
            Hoy
          </Link>
          <Link
            href={`/admin/asistencias?d=${toDateInput(addDays(date, 1))}`}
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
          {user.role !== "TRAINER" && (
            <>
              <a
                href={`/admin/exportar/asistencias?from=${current}&to=${current}`}
                className="grid h-11 place-items-center rounded-lg border border-ink-700 px-3 text-sm text-ink-300 hover:text-white sm:h-auto sm:py-2"
              >
                Excel del día
              </a>
              <a
                href={`/admin/exportar/asistencias?from=${current.slice(0, 8)}01&to=${toDateInput(new Date(date.getFullYear(), date.getMonth() + 1, 0, 12))}`}
                className="grid h-11 place-items-center rounded-lg border border-ink-700 px-3 text-sm text-ink-300 hover:text-white sm:h-auto sm:py-2"
              >
                Excel del mes
              </a>
            </>
          )}
        </div>
      </div>

      <form className="flex flex-wrap items-center gap-3 rounded-xl bg-ink-900/60 p-3">
        <input type="hidden" name="d" value={current} />
        <Select name="disciplina" defaultValue={params.disciplina ?? ""} className="w-auto">
          <option value="">Todas las disciplinas</option>
          <option value="FREE_PASS">Pase libre</option>
          {disciplines.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </Select>
        <Select name="metodo" defaultValue={params.metodo ?? ""} className="w-auto">
          <option value="">Todos los métodos</option>
          <option value="QR_KIOSK">QR</option>
          <option value="DNI_KIOSK">DNI</option>
          <option value="FRONT_DESK">Recepción</option>
        </Select>
        <button
          type="submit"
          className="h-10 rounded-lg bg-ink-800 px-4 text-sm font-semibold text-white hover:bg-ink-700"
        >
          Filtrar
        </button>
        {(params.disciplina || params.metodo) && (
          <Link
            href={`/admin/asistencias?d=${current}`}
            className="text-xs text-ink-500 hover:text-white"
          >
            Limpiar filtros
          </Link>
        )}
      </form>

      <Card>
        <CardHeader
          title="Registrar asistencia manual"
          description="Para cuando el alumno olvidó marcar en el kiosco."
        />
        <form
          action={manualAttendanceAction}
          className="flex flex-wrap gap-3 p-4 sm:p-5"
        >
          <Select name="memberId" defaultValue="" className="w-full sm:max-w-sm sm:flex-1">
            <option value="">Elegí un alumno…</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.lastName}, {m.firstName} — {dniText(m.dni)}
              </option>
            ))}
          </Select>
          <Button className="w-full sm:w-auto">Registrar</Button>
        </form>
      </Card>

      <Card>
        {attendances.length === 0 ? (
          <EmptyState title="Todavía no hay asistencias registradas este día." />
        ) : (
          <>
            <MobileList>
              {attendances.map((a) => (
                <MobileItem key={a.id}>
                  <MobileItemTop>
                    <Link
                      href={`/admin/socios/${a.memberId}`}
                      className="font-semibold text-white"
                    >
                      {a.member.lastName}, {a.member.firstName}
                    </Link>
                    <span className="shrink-0 font-mono text-sm text-ink-300">
                      {formatTime(a.checkedInAt)}
                    </span>
                  </MobileItemTop>
                  <MobileMeta className="font-mono text-ink-400">
                    {dniText(a.member.dni)}
                  </MobileMeta>
                  <div className="flex items-center justify-between gap-3">
                    <MobileMeta>
                      {a.discipline?.name ?? a.planName ?? "Pase libre"} ·{" "}
                      {METHOD_LABEL[a.method] ?? a.method}
                    </MobileMeta>
                    <form action={deleteAttendanceAction}>
                      <input type="hidden" name="id" value={a.id} />
                      <button className="px-2 py-1 text-xs text-ink-500 hover:text-rose-400">
                        eliminar
                      </button>
                    </form>
                  </div>
                </MobileItem>
              ))}
            </MobileList>

            <DesktopTable>
              <Table>
                <thead>
                  <tr>
                    <Th>Hora</Th>
                    <Th>Alumno</Th>
                    <Th>DNI</Th>
                    <Th>Disciplina</Th>
                    <Th>Método</Th>
                    <Th />
                  </tr>
                </thead>
                <tbody>
                  {attendances.map((a) => (
                    <tr key={a.id}>
                      <Td className="font-mono text-xs text-ink-300">
                        {formatTime(a.checkedInAt)}
                      </Td>
                      <Td>
                        <Link
                          href={`/admin/socios/${a.memberId}`}
                          className="font-medium text-white hover:text-brand-400"
                        >
                          {a.member.lastName}, {a.member.firstName}
                        </Link>
                      </Td>
                      <Td className="font-mono text-xs text-ink-400">{a.member.dni ?? "Pendiente"}</Td>
                      <Td className="text-ink-400">
                        {a.discipline?.name ?? a.planName ?? "Pase libre"}
                      </Td>
                      <Td className="text-xs text-ink-500">
                        {METHOD_LABEL[a.method] ?? a.method}
                      </Td>
                      <Td className="text-right">
                        <form action={deleteAttendanceAction}>
                          <input type="hidden" name="id" value={a.id} />
                          <button className="text-xs text-ink-600 hover:text-rose-400">
                            eliminar
                          </button>
                        </form>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </DesktopTable>
          </>
        )}
      </Card>
    </div>
  );
}
