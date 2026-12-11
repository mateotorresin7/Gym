import { DisciplineForm } from "@/components/settings-forms";
import { Badge, Button, Card, CardHeader, EmptyState } from "@/components/ui";
import { toggleDisciplineAction } from "@/lib/actions/disciplines";
import { MANAGER_ROLES, requireUser } from "@/lib/auth";
import { disciplineReport, listDisciplines } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function DisciplinasPage() {
  await requireUser(MANAGER_ROLES);
  const [disciplines, report] = await Promise.all([listDisciplines(), disciplineReport()]);
  const totalVisits = disciplines.reduce((acc, d) => acc + report.of(d.id).visits, 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-white uppercase">Disciplinas</h1>
        <p className="text-sm text-ink-400">
          Boxeo, Jiu-Jitsu, MMA, Muay Thai… se usan al crear clases, planes individuales y
          graduaciones. Desactivar una no borra las clases ni el historial ya cargados.
        </p>
      </div>

      <Card>
        <CardHeader
          title="Alumnos por modalidad"
          description={`Con cuota vigente hoy, según la disciplina de su plan. Pase libre aparte: ${report.freePass} alumno${report.freePass === 1 ? "" : "s"} (todas las disciplinas). Asistencias de los últimos 30 días, por la disciplina de la clase.`}
        />
        <ul className="divide-y divide-ink-850 text-sm">
          {disciplines
            .filter((d) => d.active)
            .map((d) => {
              const r = report.of(d.id);
              const share = totalVisits ? (r.visits / totalVisits) * 100 : 0;
              return (
                <li key={d.id} className="grid gap-2 px-5 py-3 sm:grid-cols-[10rem_1fr_auto] sm:items-center">
                  <span className="flex items-center gap-2 font-semibold text-white">
                    <span className="size-2.5 rounded-full" style={{ backgroundColor: d.color }} />
                    {d.name}
                  </span>
                  <div className="h-1.5 rounded-full bg-ink-850" title={`${r.visits} asistencias (${Math.round(share)} %)`}>
                    <div className="h-full rounded-full" style={{ width: `${share}%`, backgroundColor: d.color }} />
                  </div>
                  <span className="text-xs text-ink-400 sm:text-right">
                    <span className="font-semibold text-white">{r.members}</span> con plan ·{" "}
                    <span className="font-semibold text-white">{r.visitors}</span> vinieron ·{" "}
                    {r.visits} asistencias
                  </span>
                </li>
              );
            })}
        </ul>
        {report.unassignedVisits > 0 && (
          <p className="border-t border-ink-850 px-5 py-2.5 text-xs text-ink-500">
            {report.unassignedVisits} asistencias de pase libre sin turno no se pueden asignar a una disciplina.
          </p>
        )}
      </Card>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          {disciplines.length === 0 && (
            <Card>
              <EmptyState title="Todavía no hay disciplinas cargadas." />
            </Card>
          )}

          {disciplines.map((d) => (
            <Card key={d.id}>
              <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div className="flex items-center gap-3">
                  <span className="size-3 rounded-full" style={{ backgroundColor: d.color }} />
                  <p className="font-bold text-white">{d.name}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge
                    className={
                      d.active
                        ? "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30"
                        : undefined
                    }
                  >
                    {d.active ? "Activa" : "Inactiva"}
                  </Badge>
                  <form action={toggleDisciplineAction}>
                    <input type="hidden" name="id" value={d.id} />
                    <Button size="sm" variant="secondary">
                      {d.active ? "Desactivar" : "Activar"}
                    </Button>
                  </form>
                </div>
              </div>

              <details>
                <summary className="cursor-pointer border-t border-ink-800 px-5 py-2.5 text-xs font-semibold tracking-wide text-ink-400 uppercase hover:text-white">
                  Editar
                </summary>
                <div className="border-t border-ink-800">
                  <DisciplineForm
                    discipline={{
                      id: d.id,
                      name: d.name,
                      color: d.color,
                      active: d.active,
                      sortOrder: d.sortOrder,
                    }}
                  />
                </div>
              </details>
            </Card>
          ))}
        </div>

        <Card className="h-fit">
          <CardHeader title="Nueva disciplina" />
          <DisciplineForm />
        </Card>
      </div>
    </div>
  );
}
