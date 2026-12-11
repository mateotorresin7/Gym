import { PlanForm } from "@/components/settings-forms";
import { Badge, Button, Card, CardHeader, EmptyState } from "@/components/ui";
import { deletePlanAction, togglePlanAction } from "@/lib/actions/settings";
import { MANAGER_ROLES, requireUser } from "@/lib/auth";
import { availabilityLabel, durationLabel, PLAN_KIND_LABEL, planIsAvailable } from "@/lib/plans";
import { listDisciplines, listPlans } from "@/lib/queries";
import { formatMoney, toDateInput } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function PlanesPage() {
  await requireUser(MANAGER_ROLES);
  const [plans, allDisciplines] = await Promise.all([listPlans(), listDisciplines()]);
  const disciplines = allDisciplines.map((d) => ({ id: d.id, name: d.name }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-white uppercase">Planes</h1>
        <p className="text-sm text-ink-400">
          Los planes activos se muestran en la landing y se usan al cobrar cuotas. Cambiar un
          precio no modifica lo que ya pagó cada alumno.
        </p>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          {plans.length === 0 && (
            <Card>
              <EmptyState title="Todavía no hay planes cargados." />
            </Card>
          )}

          {plans.map((p) => (
            <Card key={p.id}>
              <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div>
                  <p className="font-bold text-white">
                    {p.name}
                    {p.featured && (
                      <span className="ml-2 rounded-full bg-brand-600/20 px-2 py-0.5 text-[11px] font-bold text-brand-300 uppercase">
                        destacado
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-ink-500">
                    {formatMoney(p.price)} · {durationLabel(p)} ·{" "}
                    {p.kind === "MULTI_DISCIPLINE"
                      ? `elige ${p.disciplineCount} de `
                      : p.kind === "SINGLE_DISCIPLINE"
                        ? "elige 1 de "
                        : ""}
                    {p.disciplines.length
                      ? p.disciplines.map((d) => d.name).join(", ")
                      : "todas las disciplinas"}
                    {p.maxMembers > 1 ? ` · familiar hasta ${p.maxMembers} personas` : ""}
                  </p>
                  {(availabilityLabel(p) || p.conditions) && (
                    <p className="mt-0.5 text-xs text-ink-500">
                      {availabilityLabel(p) && (
                        <span className={planIsAvailable(p) ? "text-ink-400" : "text-amber-400"}>
                          Se vende {availabilityLabel(p)}
                          {p.active && !planIsAvailable(p) ? " (fuera de vigencia)" : ""}
                        </span>
                      )}
                      {availabilityLabel(p) && p.conditions ? " · " : ""}
                      {p.conditions}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Badge
                    className={
                      p.kind === "FREE_PASS"
                        ? "bg-sky-500/15 text-sky-300 ring-sky-500/30"
                        : undefined
                    }
                  >
                    {PLAN_KIND_LABEL[p.kind]}
                  </Badge>
                  <Badge
                    className={
                      p.active
                        ? "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30"
                        : undefined
                    }
                  >
                    {p.active ? "Activo" : "Inactivo"}
                  </Badge>
                  <form action={togglePlanAction}>
                    <input type="hidden" name="id" value={p.id} />
                    <Button size="sm" variant="secondary">
                      {p.active ? "Desactivar" : "Activar"}
                    </Button>
                  </form>
                  {p._count.memberships === 0 && (
                    <form action={deletePlanAction}>
                      <input type="hidden" name="id" value={p.id} />
                      <Button size="sm" variant="danger" title="Sólo para planes que nunca se vendieron">
                        Eliminar
                      </Button>
                    </form>
                  )}
                </div>
              </div>

              <details>
                <summary className="cursor-pointer border-t border-ink-800 px-5 py-2.5 text-xs font-semibold tracking-wide text-ink-400 uppercase hover:text-white">
                  Editar
                </summary>
                <div className="border-t border-ink-800">
                  <PlanForm
                    plan={{
                      id: p.id,
                      name: p.name,
                      description: p.description,
                      kind: p.kind,
                      price: String(p.price),
                      durationDays: p.durationDays,
                      durationMonths: p.durationMonths,
                      weeklyQuota: p.weeklyQuota,
                      disciplineCount: p.disciplineCount,
                      maxMembers: p.maxMembers,
                      availableFrom: p.availableFrom ? toDateInput(p.availableFrom) : null,
                      availableUntil: p.availableUntil ? toDateInput(p.availableUntil) : null,
                      conditions: p.conditions,
                      disciplineIds: p.disciplines.map((d) => d.id),
                      featured: p.featured,
                      active: p.active,
                      sortOrder: p.sortOrder,
                    }}
                    disciplines={disciplines}
                  />
                </div>
              </details>
            </Card>
          ))}
        </div>

        <Card className="h-fit">
          <CardHeader title="Nuevo plan" />
          <PlanForm disciplines={disciplines} />
        </Card>
      </div>
    </div>
  );
}
