import Link from "next/link";
import type { LeadStatus } from "@prisma/client";

import { LeadForm } from "@/components/lead-forms";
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
import { requireUser, STAFF_ROLES } from "@/lib/auth";
import { getGym } from "@/lib/gym";
import {
  LEAD_STATUS_CLASS,
  LEAD_STATUS_LABEL,
  leadFunnel,
  listLeads,
  toTrialSlots,
  upcomingTrialSessions,
} from "@/lib/leads";
import { listDisciplines } from "@/lib/queries";
import { cn, formatDate, formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

const FILTERS: { value: "open" | "all" | LeadStatus; label: string }[] = [
  { value: "open", label: "Abiertos" },
  { value: "SCHEDULED", label: "Agendados" },
  { value: "ATTENDED", label: "Vinieron" },
  { value: "NO_SHOW", label: "No vinieron" },
  { value: "CONVERTED", label: "Inscriptos" },
  { value: "LOST", label: "No siguieron" },
  { value: "all", label: "Todos" },
];

export default async function PruebaPage({
  searchParams,
}: {
  searchParams: Promise<{ f?: string }>;
}) {
  await requireUser(STAFF_ROLES);
  const gym = await getGym();
  const f = (await searchParams).f;
  const filter = FILTERS.find((x) => x.value === f)?.value ?? "open";

  const [leads, funnel, sessions, disciplines] = await Promise.all([
    listLeads(filter),
    leadFunnel(90),
    upcomingTrialSessions(gym.id),
    listDisciplines(true),
  ]);
  const now = new Date();

  const next = (l: (typeof leads)[number]) => {
    if (l.status === "SCHEDULED" && l.trialAt && l.trialAt < now) return "¿Vino? Marcalo";
    if (l.status === "SCHEDULED") return "Esperar la clase";
    if (l.status === "ATTENDED") return "Ofrecerle inscribirse";
    if (l.status === "NO_SHOW" || l.status === "NEW") return "Agendar clase";
    return "";
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-white uppercase">Clases de prueba</h1>
        <p className="text-sm text-ink-400">
          Interesados que pidieron una clase (en recepción o desde{" "}
          <Link href="/prueba" className="text-brand-400 hover:text-brand-300" target="_blank">
            la página pública
          </Link>
          ), su clase agendada y el seguimiento hasta que se inscriben. Al inscribirlos los datos pasan
          solos a la ficha del alumno.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat label="Interesados" value={String(funnel.total)} hint="últimos 90 días" />
        <Stat label="Vinieron a la prueba" value={String(funnel.came)} hint={`${funnel.byStatus.NO_SHOW} no vinieron`} />
        <Stat label="Se inscribieron" value={String(funnel.byStatus.CONVERTED)} hint="de los interesados del período" />
        <Stat
          label="Conversión"
          value={`${Math.round(funnel.conversion * 100)} %`}
          hint={funnel.came ? `${Math.round((funnel.byStatus.CONVERTED / funnel.came) * 100)} % de los que vinieron` : "—"}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <div className="flex flex-wrap gap-1.5 border-b border-ink-800 px-5 py-3">
            {FILTERS.map((x) => (
              <Link
                key={x.value}
                href={`/admin/prueba?f=${x.value}`}
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-semibold",
                  x.value === filter ? "bg-brand-600/20 text-brand-300 ring-1 ring-brand-600/40" : "text-ink-400 hover:text-white",
                )}
              >
                {x.label}
              </Link>
            ))}
          </div>
          {leads.length === 0 ? (
            <EmptyState title="No hay interesados en esta lista." />
          ) : (
            <>
              <MobileList>
                {leads.map((l) => (
                  <MobileItem key={l.id}>
                    <MobileItemTop>
                      <Link href={`/admin/prueba/${l.id}`} className="font-semibold text-white">
                        {l.firstName} {l.lastName}
                      </Link>
                      <Badge className={LEAD_STATUS_CLASS[l.status]}>{LEAD_STATUS_LABEL[l.status]}</Badge>
                    </MobileItemTop>
                    <MobileMeta>
                      {l.trialAt ? `Prueba ${formatDateTime(l.trialAt)}` : "Sin clase agendada"}
                      {l.discipline ? ` · ${l.discipline.name}` : ""} {next(l) && `· ${next(l)}`}
                    </MobileMeta>
                  </MobileItem>
                ))}
              </MobileList>
              <DesktopTable>
                <Table>
                  <thead>
                    <tr>
                      <Th>Interesado</Th>
                      <Th>Disciplina</Th>
                      <Th>Clase de prueba</Th>
                      <Th>Estado</Th>
                      <Th>Próximo paso</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {leads.map((l) => (
                      <tr key={l.id}>
                        <Td>
                          <Link href={`/admin/prueba/${l.id}`} className="font-semibold text-white hover:text-brand-400">
                            {l.firstName} {l.lastName}
                          </Link>
                          <span className="block text-xs text-ink-500">
                            {[l.phone, l.email].filter(Boolean).join(" · ")}
                            {l.fromWeb ? " · desde la web" : ""}
                          </span>
                        </Td>
                        <Td className="text-ink-300">{l.discipline?.name ?? "—"}</Td>
                        <Td className="text-ink-400">
                          {l.trialSession ? (
                            <>
                              {formatDateTime(l.trialSession.startsAt)}
                              <span className="block text-xs text-ink-500">{l.trialSession.gymClass.name}</span>
                            </>
                          ) : (
                            "—"
                          )}
                        </Td>
                        <Td>
                          <Badge className={LEAD_STATUS_CLASS[l.status]}>{LEAD_STATUS_LABEL[l.status]}</Badge>
                          {l.status === "LOST" && l.lostReason && (
                            <span className="block text-xs text-ink-500">{l.lostReason}</span>
                          )}
                          {l.member && (
                            <Link href={`/admin/socios/${l.member.id}`} className="block text-xs text-brand-400">
                              Ver alumno
                            </Link>
                          )}
                        </Td>
                        <Td className="text-xs text-ink-400">
                          {next(l)}
                          <span className="block text-ink-600">desde {formatDate(l.createdAt)}</span>
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </DesktopTable>
            </>
          )}
        </Card>

        <Card className="h-fit">
          <CardHeader title="Nuevo interesado" description="Con o sin clase agendada. Se puede agendar después." />
          <LeadForm disciplines={disciplines.map((d) => ({ id: d.id, name: d.name }))} slots={toTrialSlots(sessions)} />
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
