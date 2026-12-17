import Link from "next/link";

import { BulkInsuranceForm } from "@/components/insurance-forms";
import { Badge, Card, CardHeader, EmptyState, Table, Td, Th } from "@/components/ui";
import { MANAGER_ROLES, requireUser } from "@/lib/auth";
import { getGym } from "@/lib/gym";
import {
  INSURANCE_CLASS,
  INSURANCE_LABEL,
  INSURANCE_MONTHS,
  INSURANCE_NAME,
  INSURANCE_SOON_DAYS,
  insuranceEnd,
  insuranceState,
  type InsuranceState,
} from "@/lib/insurance";
import { prisma } from "@/lib/prisma";
import { calendarDaysUntil, cn, formatDate, fullName, toDateInput } from "@/lib/utils";

export const dynamic = "force-dynamic";

const ORDER: InsuranceState[] = ["ACTIVE", "EXPIRING", "EXPIRED", "NONE"];

export default async function SegurosPage({ searchParams }: { searchParams: Promise<{ estado?: string }> }) {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const { estado } = await searchParams;
  const filter = ORDER.find((s) => s === estado) ?? null;

  const members = await prisma.member.findMany({
    where: { gymId: gym.id, suspended: false },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      phone: true,
      joinedAt: true,
      notes: true,
      insurances: { orderBy: { endDate: "desc" }, take: 1 },
    },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
  });
  const rows = members.map((m) => ({ ...m, latest: m.insurances[0] ?? null, state: insuranceState(m.insurances[0]) }));
  const count = (s: InsuranceState) => rows.filter((r) => r.state === s).length;
  // Primero lo que vence antes; los que no tienen nada registrado, al final.
  const end = (r: (typeof rows)[number]) => r.latest?.endDate.getTime() ?? Number.MAX_SAFE_INTEGER;
  const shown = rows.filter((r) => !filter || r.state === filter).sort((a, b) => end(a) - end(b));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-white uppercase">{INSURANCE_NAME}</h1>
        <p className="text-sm text-ink-400">
          Dura {INSURANCE_MONTHS} meses y va aparte de la cuota: no cambia el plan ni el estado del alumno. No incluye a
          los suspendidos.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {ORDER.map((s) => (
          <Link key={s} href={filter === s ? "/admin/seguros" : `/admin/seguros?estado=${s}`}>
            <Card
              className={cn("h-full p-4 transition-colors hover:border-ink-600", filter === s && "ring-1 ring-brand-500")}
            >
              <p className="label mb-1">{INSURANCE_LABEL[s]}</p>
              <p className="text-2xl font-black text-white">{count(s)}</p>
              {s === "EXPIRING" && <p className="text-xs text-ink-500">próximos {INSURANCE_SOON_DAYS} días</p>}
            </Card>
          </Link>
        ))}
      </div>

      {filter === "NONE" ? (
        <Card>
          <CardHeader
            title="Sin seguro registrado"
            description="Marcá a los que ya lo tienen pago: se carga desde su fecha de alta, sin sumar a la caja. Después podés corregir la fecha en cada ficha."
          />
          <BulkInsuranceForm
            members={shown.map((m) => ({
              id: m.id,
              name: fullName(m),
              joined: formatDate(m.joinedAt),
              until: insuranceEnd(toDateInput(m.joinedAt)).split("-").reverse().join("/"),
              // Los traídos de Finegym guardan en las notas el plan que se veía allá.
              hint: /seguro ecco/i.test(m.notes ?? ""),
            }))}
          />
          {shown.length === 0 && <EmptyState title="Todos tienen el seguro registrado." />}
        </Card>
      ) : (
        <Card>
          <CardHeader
            title={filter ? INSURANCE_LABEL[filter] : "Todos los alumnos"}
            description={`${shown.length} alumno${shown.length === 1 ? "" : "s"}`}
            action={
              count("NONE") > 0 ? (
                <Link href="/admin/seguros?estado=NONE" className="text-xs font-semibold text-brand-400 hover:underline">
                  Cargar los que faltan
                </Link>
              ) : undefined
            }
          />
          {shown.length === 0 ? (
            <EmptyState title="No hay alumnos en este grupo." />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <thead>
                  <tr>
                    <Th>Alumno</Th>
                    <Th>Estado</Th>
                    <Th>Vence</Th>
                    <Th>Pagado el</Th>
                    <Th>Contacto</Th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((m) => {
                    const days = m.latest ? calendarDaysUntil(m.latest.endDate) : 0;
                    return (
                      <tr key={m.id}>
                        <Td>
                          <Link
                            href={`/admin/socios/${m.id}#seguro`}
                            className="font-medium text-white hover:text-brand-400"
                          >
                            {fullName(m)}
                          </Link>
                        </Td>
                        <Td>
                          <Badge className={INSURANCE_CLASS[m.state]}>{INSURANCE_LABEL[m.state]}</Badge>
                        </Td>
                        <Td className="text-ink-300">
                          {m.latest ? (
                            <>
                              {formatDate(m.latest.endDate)}
                              <span className="ml-1 text-xs text-ink-500">
                                ({days >= 0 ? `${days} d` : `hace ${Math.abs(days)} d`})
                              </span>
                            </>
                          ) : (
                            "—"
                          )}
                        </Td>
                        <Td className="text-ink-400">{m.latest ? formatDate(m.latest.paidAt) : "—"}</Td>
                        <Td className="text-xs text-ink-400">{m.phone ?? "—"}</Td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
