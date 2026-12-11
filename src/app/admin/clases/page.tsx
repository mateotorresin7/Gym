import { ClassForm } from "@/components/class-form";
import { GenerateSessionsForm } from "@/components/new-session-form";
import { Badge, Button, Card, CardHeader, EmptyState } from "@/components/ui";
import { toggleClassAction } from "@/lib/actions/classes";
import { MANAGER_ROLES, requireUser } from "@/lib/auth";
import { listClasses, listDisciplines, listStaff } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function ClasesAdminPage() {
  await requireUser(MANAGER_ROLES);
  const [classes, staff, disciplines] = await Promise.all([
    listClasses(),
    listStaff(),
    listDisciplines(),
  ]);
  const trainers = staff
    .filter((s) => s.role === "TRAINER" || s.role === "OWNER")
    .map((s) => ({ id: s.id, name: s.name }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-white uppercase">Clases</h1>
        <p className="text-sm text-ink-400">
          Grilla de turnos por disciplina. Las disciplinas se administran en{" "}
          <a href="/admin/disciplinas" className="text-brand-400 hover:underline">
            Disciplinas
          </a>
          .
        </p>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          {classes.length === 0 && (
            <Card>
              <EmptyState
                title="Todavía no hay clases"
                description="Creá la primera con el formulario de la derecha."
              />
            </Card>
          )}

          {classes.map((c) => (
            <Card key={c.id}>
              <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div className="flex items-center gap-3">
                  <span
                    className="size-3 rounded-full"
                    style={{ backgroundColor: c.color }}
                  />
                  <div>
                    <p className="font-bold text-white">
                      {c.name}
                      <span className="ml-2 text-xs font-medium text-ink-500">
                        {c.discipline.name}
                      </span>
                    </p>
                    <p className="text-xs text-ink-500">
                      {c.durationMin} min · {c.capacity} lugares
                      {c.room ? ` · ${c.room}` : ""}
                      {c.trainer ? ` · ${c.trainer.name}` : " · sin profe"}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Badge
                    className={
                      c.active
                        ? "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30"
                        : undefined
                    }
                  >
                    {c.active ? "Publicada" : "Oculta"}
                  </Badge>
                  <form action={toggleClassAction}>
                    <input type="hidden" name="id" value={c.id} />
                    <Button size="sm" variant="secondary">
                      {c.active ? "Ocultar" : "Publicar"}
                    </Button>
                  </form>
                </div>
              </div>

              <details>
                <summary className="cursor-pointer border-t border-ink-800 px-5 py-2.5 text-xs font-semibold tracking-wide text-ink-400 uppercase hover:text-white">
                  Editar
                </summary>
                <div className="border-t border-ink-800">
                  <ClassForm
                    gymClass={{
                      id: c.id,
                      name: c.name,
                      disciplineId: c.disciplineId,
                      description: c.description,
                      durationMin: c.durationMin,
                      capacity: c.capacity,
                      room: c.room,
                      level: c.level,
                      imageUrl: c.imageUrl,
                      color: c.color,
                      trainerId: c.trainerId,
                      active: c.active,
                    }}
                    trainers={trainers}
                    disciplines={disciplines}
                  />
                </div>
              </details>
            </Card>
          ))}
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Nueva clase" />
            {disciplines.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  title="Primero cargá una disciplina"
                  description="Toda clase pertenece a una disciplina (Boxeo, Jiu-Jitsu, MMA, Muay Thai…)."
                  action={
                    <a href="/admin/disciplinas" className="text-sm font-semibold text-brand-400 hover:underline">
                      Ir a Disciplinas →
                    </a>
                  }
                />
              </div>
            ) : (
              <ClassForm trainers={trainers} disciplines={disciplines} />
            )}
          </Card>

          {classes.length > 0 && (
            <Card>
              <CardHeader
                title="Generar grilla de turnos"
                description="Repite una clase en los días elegidos durante varias semanas."
              />
              <GenerateSessionsForm
                classes={classes.map((c) => ({
                  id: c.id,
                  name: c.name,
                  capacity: c.capacity,
                }))}
              />
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
