import Link from "next/link";

import { TeacherForm } from "@/components/teacher-forms";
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
import { MANAGER_ROLES, requireUser } from "@/lib/auth";
import { getGym } from "@/lib/gym";
import { listDisciplines } from "@/lib/queries";
import { dayStart } from "@/lib/reports";
import {
  PAY_RATE_SUFFIX,
  PAY_SCHEME_LABEL,
  shiftPeriod,
  teachersOverview,
  validPeriod,
} from "@/lib/teachers";
import { formatMoney, formatMonth } from "@/lib/utils";

export const dynamic = "force-dynamic";

const PAID = "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30";
const PENDING = "bg-amber-500/15 text-amber-300 ring-amber-500/30";

export default async function ProfesoresPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string }>;
}) {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const period = validPeriod((await searchParams).mes);
  const [rows, disciplines] = await Promise.all([teachersOverview(gym.id, period), listDisciplines(true)]);

  const monthLabel = formatMonth(dayStart(`${period}-15`));
  const toPay = rows.filter((r) => !r.payout).reduce((acc, r) => acc + r.computed, 0);
  const paid = rows.reduce((acc, r) => acc + Number(r.payout?.amount ?? 0), 0);
  const given = rows.reduce((acc, r) => acc + r.given, 0);
  const href = (p: string) => `/admin/profesores?mes=${p}`;
  const status = (r: (typeof rows)[number]) =>
    r.payout ? (
      <Badge className={PAID}>Pagado {formatMoney(r.payout.amount)}</Badge>
    ) : r.teacher.payScheme === "NONE" ? (
      <span className="text-xs text-ink-500">—</span>
    ) : (
      <Badge className={PENDING}>A pagar {formatMoney(r.computed)}</Badge>
    );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-white uppercase">Profesores</h1>
          <p className="text-sm text-ink-400">
            Disciplinas, horarios, clases dadas y liquidación de cada mes. Las clases dadas son los
            turnos ya pasados que no se cancelaron; para una suplencia, cambiá el profesor del turno en
            Turnos.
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
        <Stat label="Profesores" value={String(rows.filter((r) => r.teacher.active).length)} hint="activos" />
        <Stat label="Clases dadas" value={String(given)} hint={`en ${monthLabel}`} />
        <Stat label="Pendiente de pago" value={formatMoney(toPay)} hint="según lo calculado" />
        <Stat label="Pagado" value={formatMoney(paid)} hint="cargado en Gastos" />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title={`Liquidación de ${monthLabel}`} />
          {rows.length === 0 ? (
            <EmptyState title="Todavía no hay profesores cargados." />
          ) : (
            <>
              <MobileList>
                {rows.map((r) => (
                  <MobileItem key={r.teacher.id}>
                    <MobileItemTop>
                      <Link href={`/admin/profesores/${r.teacher.id}?mes=${period}`} className="font-semibold text-white">
                        {r.teacher.name}
                      </Link>
                      {status(r)}
                    </MobileItemTop>
                    <MobileMeta>
                      {r.teacher.teachesDisciplines.map((d) => d.name).join(", ") || "Sin disciplinas"} ·{" "}
                      {r.given} clases · {r.attendances} presentes
                    </MobileMeta>
                  </MobileItem>
                ))}
              </MobileList>
              <DesktopTable>
                <Table>
                  <thead>
                    <tr>
                      <Th>Profesor</Th>
                      <Th>Disciplinas</Th>
                      <Th>Cómo cobra</Th>
                      <Th>Clases dadas</Th>
                      <Th>Presentes</Th>
                      <Th>Liquidación</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.teacher.id}>
                        <Td>
                          <Link
                            href={`/admin/profesores/${r.teacher.id}?mes=${period}`}
                            className="font-semibold text-white hover:text-brand-400"
                          >
                            {r.teacher.name}
                          </Link>
                          {!r.teacher.active && <span className="ml-2 text-xs text-ink-500">(inactivo)</span>}
                        </Td>
                        <Td>
                          <div className="flex flex-wrap gap-1.5">
                            {r.teacher.teachesDisciplines.map((d) => (
                              <span key={d.id} className="inline-flex items-center gap-1 text-xs text-ink-300">
                                <span className="size-2 rounded-full" style={{ backgroundColor: d.color }} />
                                {d.name}
                              </span>
                            ))}
                          </div>
                        </Td>
                        <Td className="text-xs text-ink-400">
                          {PAY_SCHEME_LABEL[r.teacher.payScheme]}
                          {r.teacher.payRate && (
                            <span className="block text-ink-500">
                              {formatMoney(r.teacher.payRate)} {PAY_RATE_SUFFIX[r.teacher.payScheme]}
                            </span>
                          )}
                        </Td>
                        <Td className="font-semibold">
                          {r.given}
                          {r.cancelled > 0 && (
                            <span className="ml-1 text-xs font-normal text-ink-500">({r.cancelled} canceladas)</span>
                          )}
                        </Td>
                        <Td>{r.attendances}</Td>
                        <Td>{status(r)}</Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </DesktopTable>
            </>
          )}
        </Card>

        <Card className="h-fit">
          <CardHeader
            title="Nuevo profesor"
            description="Si no le das acceso al panel, igual figura en clases, turnos y liquidaciones."
          />
          <TeacherForm disciplines={disciplines.map((d) => ({ id: d.id, name: d.name }))} />
        </Card>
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
