import Link from "next/link";

import {
  Badge,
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
import { MANAGER_ROLES, requireUser, STAFF_ROLES } from "@/lib/auth";
import { generateRecurringExpenses, upcomingExpenses } from "@/lib/expenses";
import { getGym } from "@/lib/gym";
import {
  attendanceSeries,
  dashboardStats,
  expiringMembers,
  overdueMembers,
  sessionsOfDay,
} from "@/lib/queries";
import { daysUntil, formatDate, formatMoney, formatTime, formatWeekday } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function AdminDashboard() {
  const user = await requireUser(STAFF_ROLES);
  const canSeeExpenses = MANAGER_ROLES.includes(user.role);
  const [stats, expiring, overdue, series, today, bills] = await Promise.all([
    dashboardStats(),
    expiringMembers(),
    overdueMembers(8),
    attendanceSeries(14),
    sessionsOfDay(new Date()),
    // Los recurrentes del mes se generan acá también, así el aviso no depende de abrir Gastos.
    canSeeExpenses
      ? getGym().then((gym) => generateRecurringExpenses(gym.id)).then(() => upcomingExpenses(7))
      : Promise.resolve([]),
  ]);
  const billsTotal = bills.reduce((acc, e) => acc + Number(e.amount), 0);

  const isOwner = user.role === "OWNER";
  const maxAttendance = Math.max(...series.map((s) => s.count), 1);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-white uppercase">
          Hola, {user.name.split(" ")[0]}
        </h1>
        <p className="text-sm text-ink-400">
          Esto es lo que está pasando hoy en la academia.
        </p>
      </div>

      {bills.length > 0 && (
        <Link
          href="/admin/gastos"
          className="block rounded-xl bg-amber-500/10 px-4 py-3 text-sm ring-1 ring-amber-500/30 transition-colors hover:bg-amber-500/15"
        >
          <p className="font-semibold text-amber-200">
            ⚠ {bills.length} gasto{bills.length === 1 ? "" : "s"} pendiente{bills.length === 1 ? "" : "s"} vence
            {bills.length === 1 ? "" : "n"} en los próximos 7 días o ya venció · {formatMoney(billsTotal)}
          </p>
          <p className="mt-0.5 truncate text-xs text-amber-200/70">
            {bills
              .slice(0, 4)
              .map((e) => {
                const d = e.dueDate ? daysUntil(e.dueDate) : null;
                const when = d === null ? "" : d < 0 ? ` (vencido ${formatDate(e.dueDate!)})` : d === 0 ? " (hoy)" : ` (${formatDate(e.dueDate!)})`;
                return `${e.description} ${formatMoney(e.amount)}${when}`;
              })
              .join(" · ")}
            {bills.length > 4 ? " · …" : ""}
          </p>
        </Link>
      )}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Kpi label="Alumnos activos" value={stats.active} hint={`${stats.total} en total`} tone="emerald" />
        <Kpi label="Por vencer" value={stats.expiring} hint="próximos 7 días" tone="amber" href="/admin/socios?status=EXPIRING" />
        <Kpi label="Vencidos" value={stats.inactive} hint="cuota vencida o con deuda" tone="rose" href="/admin/socios?status=INACTIVE" />
        <Kpi
          label={isOwner ? "Ingresos del mes" : "Asistencias hoy"}
          value={isOwner ? formatMoney(stats.revenueMonth) : stats.attendancesToday}
          hint={isOwner ? `${stats.newThisMonth} altas nuevas` : `${stats.bookingsToday} turnos reservados`}
          tone="sky"
        />
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Kpi label="Pase libre" value={stats.freePassCount} hint="todas las disciplinas" tone="sky" />
        <Kpi label="Plan individual" value={stats.singleDisciplineCount} hint="una disciplina" tone="emerald" />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Asistencias de los últimos 14 días"
            description={`${stats.attendancesToday} check-ins hoy · ${stats.bookingsToday} turnos reservados`}
          />
          <div className="flex h-44 items-stretch gap-1.5 px-5 py-5">
            {series.map((d) => (
              <div key={d.date.toISOString()} className="group flex flex-1 flex-col items-center gap-1.5">
                <div className="relative flex w-full flex-1 items-end">
                  <div
                    className="w-full rounded-t bg-brand-600/70 transition-colors group-hover:bg-brand-500"
                    style={{ height: `${Math.max((d.count / maxAttendance) * 100, 3)}%` }}
                    title={`${d.count} asistencias`}
                  />
                </div>
                <span className="text-[10px] text-ink-600 capitalize">
                  {formatWeekday(d.date).slice(0, 3)}
                </span>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Turnos de hoy"
            action={
              <Link href="/admin/turnos" className="text-xs font-semibold text-brand-400 hover:text-brand-300">
                Ver agenda
              </Link>
            }
          />
          <div className="max-h-72 divide-y divide-ink-850 overflow-y-auto">
            {today.length === 0 && <EmptyState title="No hay turnos programados para hoy." />}
            {today.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-3 px-5 py-3">
                <div>
                  <p className="text-sm font-semibold text-white">
                    {formatTime(s.startsAt)} · {s.gymClass.name}
                  </p>
                  <p className="text-xs text-ink-500">
                    {s.trainer?.name ?? "Sin profe asignado"}
                  </p>
                </div>
                <Badge
                  className={
                    s.status === "CANCELLED"
                      ? "bg-rose-500/15 text-rose-300 ring-rose-500/30"
                      : undefined
                  }
                >
                  {s.status === "CANCELLED"
                    ? "Cancelada"
                    : `${s.bookings.length}/${s.capacity}`}
                </Badge>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {stats.byDiscipline.length > 0 && (
        <Card>
          <CardHeader
            title="Alumnos por disciplina"
            description="Sólo planes individuales activos (el pase libre no se atribuye a una disciplina)."
          />
          <div className="flex flex-wrap gap-4 p-5">
            {stats.byDiscipline.map((d) => (
              <div key={d.disciplineId} className="min-w-28">
                <p className="text-2xl font-black text-white">{d.count}</p>
                <p className="text-xs text-ink-500">{d.name}</p>
              </div>
            ))}
          </div>
        </Card>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader
            title="Cuotas por vencer"
            description="Contactalos antes de que se den de baja."
          />
          {expiring.length === 0 ? (
            <EmptyState title="Ninguna cuota vence en los próximos días." />
          ) : (
            <>
              <MobileList>
                {expiring.slice(0, 8).map((m) => {
                  const days = daysUntil(m.endDate);
                  return (
                    <MobileItem key={m.id}>
                      <MobileItemTop>
                        <Link
                          href={`/admin/socios/${m.member.id}`}
                          className="font-semibold text-white"
                        >
                          {m.member.lastName}, {m.member.firstName}
                        </Link>
                        <Badge className="shrink-0 bg-amber-500/15 text-amber-300 ring-amber-500/30">
                          {days <= 0 ? "hoy" : `en ${days} d`}
                        </Badge>
                      </MobileItemTop>
                      <MobileMeta>
                        {m.plan.name}
                        {m.member.phone ?? m.member.email
                          ? ` · ${m.member.phone ?? m.member.email}`
                          : ""}
                      </MobileMeta>
                    </MobileItem>
                  );
                })}
              </MobileList>

              <DesktopTable>
                <Table>
                  <thead>
                    <tr>
                      <Th>Alumno</Th>
                      <Th>Plan</Th>
                      <Th>Vence</Th>
                      <Th className="text-right">Contacto</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {expiring.slice(0, 8).map((m) => {
                  const days = daysUntil(m.endDate);
                  return (
                    <tr key={m.id}>
                      <Td>
                        <Link
                          href={`/admin/socios/${m.member.id}`}
                          className="font-medium text-white hover:text-brand-400"
                        >
                          {m.member.lastName}, {m.member.firstName}
                        </Link>
                      </Td>
                      <Td className="text-ink-400">{m.plan.name}</Td>
                      <Td>
                        <Badge className="bg-amber-500/15 text-amber-300 ring-amber-500/30">
                          {days <= 0 ? "hoy" : `en ${days} d`}
                        </Badge>
                      </Td>
                      <Td className="text-right text-xs text-ink-400">
                        {m.member.phone ?? m.member.email ?? "—"}
                      </Td>
                    </tr>
                  );
                })}
                  </tbody>
                </Table>
              </DesktopTable>
            </>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Alumnos vencidos"
            description="Con la cuota vencida o con deuda."
            action={
              <Link
                href="/admin/socios?status=INACTIVE"
                className="text-xs font-semibold text-brand-400 hover:text-brand-300"
              >
                Ver todos
              </Link>
            }
          />
          {overdue.length === 0 ? (
            <EmptyState title="¡Todos al día!" />
          ) : (
            <>
              <MobileList>
                {overdue.map((m) => (
                  <MobileItem key={m.id}>
                    <Link
                      href={`/admin/socios/${m.id}`}
                      className="font-semibold text-white"
                    >
                      {m.lastName}, {m.firstName}
                    </Link>
                    <MobileMeta>
                      {overdueReason(m)}
                      {m.phone ?? m.email ? ` · ${m.phone ?? m.email}` : ""}
                    </MobileMeta>
                  </MobileItem>
                ))}
              </MobileList>

              <DesktopTable>
                <Table>
                  <thead>
                    <tr>
                      <Th>Alumno</Th>
                      <Th>Motivo</Th>
                      <Th className="text-right">Contacto</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {overdue.map((m) => (
                  <tr key={m.id}>
                    <Td>
                      <Link
                        href={`/admin/socios/${m.id}`}
                        className="font-medium text-white hover:text-brand-400"
                      >
                        {m.lastName}, {m.firstName}
                      </Link>
                    </Td>
                    <Td className="text-ink-400">
                      {overdueReason(m)}
                    </Td>
                    <Td className="text-right text-xs text-ink-400">
                      {m.phone ?? m.email ?? "—"}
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
    </div>
  );
}

/** Por qué figura vencido: cuota en rojo, deuda o las dos cosas. */
function overdueReason(m: Awaited<ReturnType<typeof overdueMembers>>[number]) {
  const days = m.currentMembership ? daysUntil(m.currentMembership.endDate) : null;
  return [
    m.debt > 0 && `debe ${formatMoney(m.debt)}`,
    days === null ? "sin cuotas registradas" : days < 0 && `venció hace ${Math.abs(days)} d`,
  ]
    .filter(Boolean)
    .join(" · ");
}

function Kpi({
  label,
  value,
  hint,
  tone,
  href,
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone: "emerald" | "amber" | "rose" | "sky";
  href?: string;
}) {
  const tones = {
    emerald: "text-emerald-400",
    amber: "text-amber-400",
    rose: "text-rose-400",
    sky: "text-sky-400",
  };

  const content = (
    <Card className="h-full p-4 transition-colors hover:border-ink-600 sm:p-5">
      <p className="label mb-2">{label}</p>
      <p className={`text-2xl font-black sm:text-3xl ${tones[tone]}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-ink-500">{hint}</p>}
    </Card>
  );

  return href ? <Link href={href}>{content}</Link> : content;
}
