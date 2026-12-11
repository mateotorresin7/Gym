import Link from "next/link";

import { GraduationForm, RankForm } from "@/components/graduation-forms";
import { Button, Card, CardHeader, EmptyState } from "@/components/ui";
import { deleteGraduationAction, toggleRankAction } from "@/lib/actions/graduations";
import { requireUser, STAFF_ROLES } from "@/lib/auth";
import { listDisciplinesWithRanks, listGraduations, listMembers } from "@/lib/queries";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function GraduacionesPage({
  searchParams,
}: {
  searchParams: Promise<{ memberId?: string; disciplina?: string }>;
}) {
  const user = await requireUser(STAFF_ROLES);
  const params = await searchParams;

  const [disciplines, members, graduations] = await Promise.all([
    listDisciplinesWithRanks(),
    listMembers(),
    listGraduations({ disciplineId: params.disciplina }),
  ]);

  const canManageRanks = user.role === "OWNER" || user.role === "ADMIN";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-white uppercase">
          Graduaciones
        </h1>
        <p className="text-sm text-ink-400">
          Cinturones, grados y niveles por disciplina. La decisión final queda siempre a
          cargo del profesor.
        </p>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card>
            <CardHeader title="Registrar graduación" />
            {disciplines.length === 0 ? (
              <EmptyState
                title="Primero cargá una disciplina"
                description="Las graduaciones se agrupan por disciplina."
              />
            ) : (
              <GraduationForm
                disciplines={disciplines}
                members={members.map((m) => ({
                  id: m.id,
                  firstName: m.firstName,
                  lastName: m.lastName,
                  dni: m.dni,
                }))}
                defaultMemberId={params.memberId}
              />
            )}
          </Card>

          <Card>
            <CardHeader
              title="Historial de graduaciones"
              description={
                params.disciplina
                  ? "Filtrado por disciplina."
                  : "Todas las disciplinas, más recientes primero."
              }
            />
            {graduations.length === 0 ? (
              <EmptyState title="Todavía no hay graduaciones registradas." />
            ) : (
              <ul className="divide-y divide-ink-850 text-sm">
                {graduations.map((g) => (
                  <li key={g.id} className="flex items-center justify-between gap-3 px-5 py-3">
                    <div className="min-w-0">
                      <Link
                        href={`/admin/socios/${g.memberId}`}
                        className="font-medium text-white hover:text-brand-400"
                      >
                        {g.member.lastName}, {g.member.firstName}
                      </Link>
                      <p className="text-xs text-ink-500">
                        {g.discipline.name} · {g.rank.name}
                        {g.stripes ? ` (${g.stripes})` : ""} · {formatDate(g.grantedAt)}
                        {g.grantedBy ? ` · ${g.grantedBy.name}` : ""}
                      </p>
                    </div>
                    {canManageRanks && (
                      <form action={deleteGraduationAction} className="shrink-0">
                        <input type="hidden" name="id" value={g.id} />
                        <button className="text-xs text-ink-600 hover:text-rose-400">
                          eliminar
                        </button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          {disciplines.map((d) => (
            <Card key={d.id}>
              <CardHeader title={d.name} description={`${d.ranks.length} grado(s) configurados`} />
              {d.ranks.length > 0 && (
                <ul className="divide-y divide-ink-850">
                  {d.ranks.map((r) => (
                    <li key={r.id} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
                      <span className={r.active ? "text-white" : "text-ink-600 line-through"}>
                        {r.sortOrder + 1}. {r.name}
                      </span>
                      {canManageRanks && (
                        <form action={toggleRankAction}>
                          <input type="hidden" name="id" value={r.id} />
                          <Button size="sm" variant="secondary" type="submit">
                            {r.active ? "Desactivar" : "Activar"}
                          </Button>
                        </form>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {canManageRanks && (
                <details>
                  <summary className="cursor-pointer border-t border-ink-800 px-4 py-2.5 text-xs font-semibold tracking-wide text-ink-400 uppercase hover:text-white">
                    Agregar grado
                  </summary>
                  <div className="border-t border-ink-800">
                    <RankForm disciplines={[{ id: d.id, name: d.name }]} />
                  </div>
                </details>
              )}
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
