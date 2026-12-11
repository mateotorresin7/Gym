import { DisciplineForm } from "@/components/settings-forms";
import { Badge, Button, Card, CardHeader, EmptyState } from "@/components/ui";
import { toggleDisciplineAction } from "@/lib/actions/disciplines";
import { MANAGER_ROLES, requireUser } from "@/lib/auth";
import { listDisciplines } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function DisciplinasPage() {
  await requireUser(MANAGER_ROLES);
  const disciplines = await listDisciplines();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-white uppercase">Disciplinas</h1>
        <p className="text-sm text-ink-400">
          Boxeo, Jiu-Jitsu, MMA, Muay Thai… se usan al crear clases, planes individuales y
          graduaciones. Desactivar una no borra las clases ni el historial ya cargados.
        </p>
      </div>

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
