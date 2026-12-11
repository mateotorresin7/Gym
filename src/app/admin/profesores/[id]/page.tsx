import Link from "next/link";
import { notFound } from "next/navigation";

import { PayoutForm, TeacherForm } from "@/components/teacher-forms";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  DesktopTable,
  EmptyState,
  MobileItem,
  MobileItemTop,
  MobileList,
  MobileMeta,
  Table,
  Td,
  Th,
} from "@/components/ui";
import { undoPayoutAction } from "@/lib/actions/teachers";
import { getSessionUser, MANAGER_ROLES } from "@/lib/auth";
import { getGym } from "@/lib/gym";
import { listDisciplines } from "@/lib/queries";
import { dayStart } from "@/lib/reports";
import {
  PAY_RATE_SUFFIX,
  PAY_SCHEME_LABEL,
  requireTeacherAccess,
  shiftPeriod,
  teacherDetail,
  validPeriod,
  type TeacherSession,
} from "@/lib/teachers";
import { formatDate, formatMoney, formatMonth, formatTime, formatWeekday } from "@/lib/utils";

export const dynamic = "force-dynamic";

const SESSION_STATUS: Record<TeacherSession["status"], { label: string; className: string }> = {
  GIVEN: { label: "Dada", className: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30" },
  CANCELLED: { label: "Cancelada", className: "bg-ink-800 text-ink-400 ring-ink-700" },
  UPCOMING: { label: "Próxima", className: "bg-sky-500/15 text-sky-300 ring-sky-500/30" },
};

export default async function ProfesorPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ mes?: string }>;
}) {
  const { id: rawId } = await params;
  // "/admin/profesores/yo": la ficha propia, para el menú del entrenador.
  const session = await getSessionUser();
  const id = rawId === "yo" && session ? session.id : rawId;
  const user = await requireTeacherAccess(id);
  const canManage = MANAGER_ROLES.includes(user.role);

  const gym = await getGym();
  const period = validPeriod((await searchParams).mes);
  const [detail, disciplines] = await Promise.all([
    teacherDetail(gym.id, id, period),
    canManage ? listDisciplines(true) : Promise.resolve([]),
  ]);
  if (!detail) notFound();
  const { teacher } = detail;

  const monthLabel = formatMonth(dayStart(`${period}-15`));
  const href = (p: string) => `/admin/profesores/${rawId}?mes=${p}`;

  return (
    <div className="space-y-6">
      {canManage && (
        <Link href={`/admin/profesores?mes=${period}`} className="text-sm text-ink-400 hover:text-white">
          ← Volver a profesores
        </Link>
      )}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-white uppercase">{teacher.name}</h1>
          <p className="text-sm text-ink-400">
            {teacher.teachesDisciplines.map((d) => d.name).join(", ") || "Sin disciplinas asignadas"} ·{" "}
            {PAY_SCHEME_LABEL[teacher.payScheme]}
            {teacher.payRate ? ` · ${formatMoney(teacher.payRate)} ${PAY_RATE_SUFFIX[teacher.payScheme]}` : ""}
          </p>
          <p className="text-xs text-ink-500">
            {[teacher.email, teacher.phone, teacher.dni && `DNI ${teacher.dni}`, teacher.bankAlias && `Alias ${teacher.bankAlias}`]
              .filter(Boolean)
              .join(" · ")}
            {!teacher.canLogin && " · sin acceso al panel"}
          </p>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <Link href={href(shiftPeriod(period, -1))} className="rounded-lg px-3 py-2 text-ink-400 hover:bg-ink-900 hover:text-white">
            ← Anterior
          </Link>
          <span className="font-semibold text-white capitalize">{monthLabel}</span>
          <Link href={href(shiftPeriod(period, 1))} className="rounded-lg px-3 py-2 text-ink-400 hover:bg-ink-900 hover:text-white">
            Siguiente →
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat label="Clases dadas" value={String(detail.given)} hint={`${detail.cancelled} canceladas · ${detail.upcoming} por dar`} />
        <Stat label="Alumnos presentes" value={String(detail.attendances)} hint="en sus clases del mes" />
        <Stat
          label="Promedio por clase"
          value={detail.given ? (detail.attendances / detail.given).toFixed(1) : "—"}
          hint="presentes"
        />
        <Stat
          label={detail.payout ? "Pagado" : "Le corresponde"}
          value={formatMoney(detail.payout ? detail.payout.amount : detail.computed)}
          hint={detail.payout ? `el ${formatDate(detail.payout.createdAt)}` : "según lo calculado"}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card>
            <CardHeader title={`Clases de ${monthLabel}`} description="Los turnos que tiene asignados, incluidas las suplencias." />
            {detail.sessions.length === 0 ? (
              <EmptyState title="No tiene turnos asignados este mes." />
            ) : (
              <>
                <MobileList>
                  {detail.sessions.map((s) => (
                    <MobileItem key={s.id}>
                      <MobileItemTop>
                        <span className="font-semibold text-white">{s.className}</span>
                        <Badge className={SESSION_STATUS[s.status].className}>{SESSION_STATUS[s.status].label}</Badge>
                      </MobileItemTop>
                      <MobileMeta>
                        {formatWeekday(s.startsAt)} {formatDate(s.startsAt)} {formatTime(s.startsAt)} ·{" "}
                        {s.status === "GIVEN" ? `${s.present} presentes` : `${s.booked} reservas`}
                      </MobileMeta>
                    </MobileItem>
                  ))}
                </MobileList>
                <DesktopTable>
                  <Table>
                    <thead>
                      <tr>
                        <Th>Fecha</Th>
                        <Th>Clase</Th>
                        <Th>Presentes</Th>
                        <Th>Estado</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.sessions.map((s) => (
                        <tr key={s.id}>
                          <Td className="text-ink-400 capitalize">
                            {formatWeekday(s.startsAt)} {formatDate(s.startsAt)} · {formatTime(s.startsAt)}
                          </Td>
                          <Td>
                            <span className="inline-flex items-center gap-2 text-white">
                              <span className="size-2 rounded-full" style={{ backgroundColor: s.color }} />
                              {s.className}
                            </span>
                          </Td>
                          <Td>{s.status === "GIVEN" ? s.present : <span className="text-ink-500">{s.booked} reservas</span>}</Td>
                          <Td>
                            <Badge className={SESSION_STATUS[s.status].className}>{SESSION_STATUS[s.status].label}</Badge>
                          </Td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </DesktopTable>
              </>
            )}
          </Card>

          {canManage && (
            <Card>
              <CardHeader title="Ficha" />
              <TeacherForm
                disciplines={disciplines.map((d) => ({ id: d.id, name: d.name }))}
                teacher={{
                  id: teacher.id,
                  name: teacher.name,
                  email: teacher.email,
                  phone: teacher.phone,
                  dni: teacher.dni,
                  bio: teacher.bio,
                  bankAlias: teacher.bankAlias,
                  teacherNotes: teacher.teacherNotes,
                  payScheme: teacher.payScheme,
                  payRate: teacher.payRate ? String(Number(teacher.payRate)) : null,
                  canLogin: teacher.canLogin,
                  disciplineIds: teacher.teachesDisciplines.map((d) => d.id),
                }}
              />
            </Card>
          )}
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Liquidación" description={`${monthLabel}`} />
            {detail.payout ? (
              <div className="space-y-3 p-5 text-sm">
                <p className="text-white">
                  Pagado <span className="font-bold">{formatMoney(detail.payout.amount)}</span> el{" "}
                  {formatDate(detail.payout.createdAt)}.
                </p>
                <p className="text-xs text-ink-500">
                  {detail.payout.classes} clases · {detail.payout.attendances} presentes · calculado{" "}
                  {formatMoney(detail.payout.computed)}
                  {detail.payout.notes ? ` · ${detail.payout.notes}` : ""}
                </p>
                {canManage && (
                  <form action={undoPayoutAction}>
                    <input type="hidden" name="id" value={detail.payout.id} />
                    <Button size="sm" variant="secondary">
                      Anular pago (borra el gasto)
                    </Button>
                  </form>
                )}
              </div>
            ) : teacher.payScheme === "NONE" ? (
              <p className="p-5 text-sm text-ink-500">No tiene liquidación configurada.</p>
            ) : (
              <>
                <div className="space-y-1 px-5 pt-5 text-sm">
                  <p className="text-ink-300">
                    {teacher.payScheme === "PER_CLASS" &&
                      `${detail.given} clases × ${formatMoney(detail.rate)} = ${formatMoney(detail.computed)}`}
                    {teacher.payScheme === "PER_ATTENDANCE" &&
                      `${detail.attendances} presentes × ${formatMoney(detail.rate)} = ${formatMoney(detail.computed)}`}
                    {teacher.payScheme === "MONTHLY" && `Sueldo fijo: ${formatMoney(detail.computed)}`}
                  </p>
                  {detail.upcoming > 0 && (
                    <p className="text-xs text-amber-300/80">
                      Le quedan {detail.upcoming} clases por dar este mes: conviene liquidar al cerrar el mes.
                    </p>
                  )}
                </div>
                {canManage ? (
                  <PayoutForm
                    userId={teacher.id}
                    period={period}
                    computed={formatMoney(detail.computed)}
                    defaultAmount={Math.round(detail.computed)}
                  />
                ) : (
                  <p className="p-5 text-xs text-ink-500">Pendiente de pago.</p>
                )}
              </>
            )}
          </Card>

          <Card>
            <CardHeader title="Horario semanal" description="Según los turnos de las próximas dos semanas." />
            {detail.schedule.length === 0 ? (
              <EmptyState title="Sin turnos próximos." />
            ) : (
              <ul className="divide-y divide-ink-850 text-sm">
                {detail.schedule.map((s) => (
                  <li key={`${s.weekday}-${s.time}-${s.className}`} className="flex items-center justify-between gap-3 px-5 py-2.5">
                    <span className="text-ink-300">
                      {s.label} · {s.time}
                    </span>
                    <span className="inline-flex items-center gap-2 text-white">
                      <span className="size-2 rounded-full" style={{ backgroundColor: s.color }} />
                      {s.className}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {detail.history.length > 0 && (
            <Card>
              <CardHeader title="Pagos anteriores" />
              <ul className="divide-y divide-ink-850 text-sm">
                {detail.history.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
                    <Link href={href(p.period)} className="text-ink-300 capitalize hover:text-white">
                      {formatMonth(dayStart(`${p.period}-15`))}
                    </Link>
                    <span className="font-semibold text-white">{formatMoney(p.amount)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <Card className="p-4 sm:p-5">
      <p className="label">{label}</p>
      <p className="mt-2 text-2xl font-black text-white">{value}</p>
      <p className="mt-1 text-xs text-ink-500">{hint}</p>
    </Card>
  );
}
