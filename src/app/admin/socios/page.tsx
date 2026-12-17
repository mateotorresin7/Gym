import Link from "next/link";

import {
  Badge,
  Card,
  DesktopTable,
  EmptyState,
  Input,
  LinkButton,
  MobileItem,
  MobileItemTop,
  MobileList,
  MobileMeta,
  Table,
  Td,
  Th,
} from "@/components/ui";
import { requireUser, STAFF_ROLES } from "@/lib/auth";
import { STATUS_CLASS, STATUS_LABEL, type MemberStatus } from "@/lib/membership";
import { listMembers } from "@/lib/queries";
import { dniText, cn, daysUntil, formatDate, formatMoney } from "@/lib/utils";

export const dynamic = "force-dynamic";

const FILTERS: { value: MemberStatus | "ALL"; label: string }[] = [
  { value: "ALL", label: "Todos" },
  { value: "ACTIVE", label: "Activos" },
  { value: "EXPIRING", label: "Por vencer" },
  { value: "INACTIVE", label: "Vencidos" },
  { value: "SUSPENDED", label: "Suspendidos" },
];

export default async function SociosPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string }>;
}) {
  const user = await requireUser(STAFF_ROLES);
  const params = await searchParams;
  const status = (params.status as MemberStatus | "ALL") ?? "ALL";
  const q = params.q ?? "";

  const members = await listMembers({ search: q, status });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-white uppercase">
            Alumnos
          </h1>
          <p className="text-sm text-ink-400">
            {members.length} alumno{members.length === 1 ? "" : "s"}
            {status !== "ALL" ? ` · ${STATUS_LABEL[status]}` : ""}
          </p>
        </div>
        <div className="flex w-full gap-2 sm:w-auto">
          {user.role !== "TRAINER" && (
            <a
              href="/admin/exportar/socios"
              className="inline-flex h-11 flex-1 items-center justify-center rounded-lg border border-ink-700 px-4 text-sm font-semibold text-ink-200 hover:text-white sm:h-10 sm:flex-none"
            >
              Exportar Excel
            </a>
          )}
          <LinkButton
            href="/admin/socios/importar"
            variant="secondary"
            className="flex-1 sm:flex-none"
          >
            Importar
          </LinkButton>
          <LinkButton href="/admin/socios/nuevo" className="flex-1 sm:flex-none">
            + Nuevo alumno
          </LinkButton>
        </div>
      </div>

      <Card className="p-4">
        <form className="flex flex-wrap items-center gap-3">
          <div className="flex w-full gap-2 sm:w-auto sm:max-w-sm sm:flex-1">
            <Input
              name="q"
              defaultValue={q}
              placeholder="Nombre, DNI, email o teléfono…"
              className="min-w-0 flex-1"
            />
            <input type="hidden" name="status" value={status} />
            <button
              type="submit"
              className="shrink-0 rounded-lg bg-ink-800 px-4 text-sm font-semibold text-white hover:bg-ink-700"
            >
              Buscar
            </button>
          </div>

          {/* En celular los filtros se arrastran de costado en vez de apilarse. */}
          <div className="-mx-1 flex w-full gap-1.5 overflow-x-auto px-1 no-scrollbar sm:mx-0 sm:ml-auto sm:w-auto sm:flex-wrap sm:overflow-visible sm:px-0">
            {FILTERS.map((f) => (
              <Link
                key={f.value}
                href={`/admin/socios?status=${f.value}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
                className={cn(
                  "shrink-0 rounded-full px-3 py-2 text-xs font-semibold transition-colors sm:py-1.5",
                  status === f.value
                    ? "bg-brand-600 text-white"
                    : "bg-ink-800 text-ink-300 hover:bg-ink-700 hover:text-white",
                )}
              >
                {f.label}
              </Link>
            ))}
          </div>
        </form>
      </Card>

      <Card>
        {members.length === 0 ? (
          <EmptyState
            title="No encontramos socios"
            description="Probá con otro término de búsqueda o cargá un alumno nuevo."
          />
        ) : (
          <>
            <MobileList>
              {members.map((m) => {
                const end = m.currentMembership?.endDate;
                const days = end ? daysUntil(end) : null;
                return (
                  <MobileItem key={m.id}>
                    <MobileItemTop>
                      <Link
                        href={`/admin/socios/${m.id}`}
                        className="font-semibold text-white"
                      >
                        {m.lastName}, {m.firstName}
                      </Link>
                      <Badge className={cn("shrink-0", STATUS_CLASS[m.status])}>
                        {STATUS_LABEL[m.status]}
                      </Badge>
                    </MobileItemTop>
                    <MobileMeta className="font-mono text-ink-400">
                      {dniText(m.dni)}
                    </MobileMeta>
                    <MobileMeta>
                      {m.currentMembership?.plan.name ?? "Sin plan"}
                      {end
                        ? ` · vence ${formatDate(end)} (${
                            days! >= 0 ? `${days} d` : `hace ${Math.abs(days!)} d`
                          })`
                        : ""}
                    </MobileMeta>
                    {m.debt > 0 && (
                      <MobileMeta className="font-semibold text-rose-400">
                        Debe {formatMoney(m.debt)}
                      </MobileMeta>
                    )}
                    {(m.phone ?? m.email) && (
                      <MobileMeta className="text-ink-400">
                        {m.phone ?? m.email}
                      </MobileMeta>
                    )}
                  </MobileItem>
                );
              })}
            </MobileList>

            <DesktopTable>
              <Table>
                <thead>
                  <tr>
                    <Th>Alumno</Th>
                    <Th>DNI</Th>
                    <Th>Estado</Th>
                    <Th>Plan</Th>
                    <Th>Vencimiento</Th>
                    <Th>Contacto</Th>
                  </tr>
                </thead>
                <tbody>
                  {members.map((m) => {
                    const end = m.currentMembership?.endDate;
                    const days = end ? daysUntil(end) : null;
                    return (
                      <tr key={m.id} className="transition-colors hover:bg-ink-900/60">
                        <Td>
                          <Link
                            href={`/admin/socios/${m.id}`}
                            className="font-semibold text-white hover:text-brand-400"
                          >
                            {m.lastName}, {m.firstName}
                          </Link>
                          <p className="text-xs text-ink-600">
                            Alumno desde {formatDate(m.joinedAt)}
                          </p>
                        </Td>
                        <Td className={cn("font-mono text-xs", m.dni ? "text-ink-300" : "text-amber-400")}>
                          {m.dni ?? "Pendiente"}
                        </Td>
                        <Td>
                          <Badge className={STATUS_CLASS[m.status]}>
                            {STATUS_LABEL[m.status]}
                          </Badge>
                          {m.debt > 0 && (
                            <p className="mt-1 text-xs font-semibold text-rose-400">
                              Debe {formatMoney(m.debt)}
                            </p>
                          )}
                        </Td>
                        <Td className="text-ink-400">
                          {m.currentMembership?.plan.name ?? "—"}
                        </Td>
                        <Td className="text-ink-400">
                          {end ? (
                            <>
                              {formatDate(end)}
                              <span className="ml-1 text-xs text-ink-600">
                                ({days! >= 0 ? `${days} d` : `hace ${Math.abs(days!)} d`})
                              </span>
                            </>
                          ) : (
                            "—"
                          )}
                        </Td>
                        <Td className="text-xs text-ink-400">
                          {m.phone ?? m.email ?? "—"}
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
    </div>
  );
}
