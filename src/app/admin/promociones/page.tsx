import Link from "next/link";

import { PromotionForm } from "@/components/promotion-form";
import { Badge, Button, Card, CardHeader, EmptyState } from "@/components/ui";
import { deletePromotionAction, togglePromotionAction } from "@/lib/actions/promotions";
import { MANAGER_ROLES, requireUser } from "@/lib/auth";
import { getGym } from "@/lib/gym";
import { prisma } from "@/lib/prisma";
import { promotionInclude, toRule } from "@/lib/promotion-service";
import {
  PROMOTION_AUDIENCE_LABEL,
  promotionBenefit,
  promotionPhase,
} from "@/lib/promotions";
import { memberOptions } from "@/lib/queries";
import { formatDate, formatMoney, toDateInput } from "@/lib/utils";

export const dynamic = "force-dynamic";

const PHASE = {
  CURRENT: { label: "Vigente", className: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30" },
  SCHEDULED: { label: "Programada", className: "bg-sky-500/15 text-sky-300 ring-sky-500/30" },
  ENDED: { label: "Terminada", className: "" },
  INACTIVE: { label: "Desactivada", className: "" },
};

const ymd = (s: string) => s.split("-").reverse().join("/");

export default async function PromocionesPage() {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const today = toDateInput(new Date());

  const [rows, plans, members, usage, recent] = await Promise.all([
    prisma.promotion.findMany({
      where: { gymId: gym.id },
      include: promotionInclude,
      orderBy: [{ active: "desc" }, { name: "asc" }],
    }),
    prisma.plan.findMany({
      where: { gymId: gym.id },
      orderBy: [{ active: "desc" }, { sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true, active: true },
    }),
    memberOptions(),
    prisma.membership.groupBy({
      by: ["promotionId"],
      where: { gymId: gym.id, promotionId: { not: null }, status: { not: "CANCELLED" } },
      _count: true,
      _sum: { discountAmount: true },
    }),
    prisma.membership.findMany({
      where: { gymId: gym.id, promotionId: { not: null } },
      orderBy: { createdAt: "desc" },
      take: 15,
      select: {
        id: true,
        createdAt: true,
        discountAmount: true,
        status: true,
        promotion: { select: { name: true } },
        plan: { select: { name: true } },
        member: { select: { id: true, firstName: true, lastName: true } },
        promotionReferral: { select: { firstName: true, lastName: true } },
      },
    }),
  ]);

  const planOptions = plans.map((p) => ({ id: p.id, label: p.active ? p.name : `${p.name} (inactivo)` }));
  const planName = new Map(plans.map((p) => [p.id, p.name]));
  const memberName = new Map(members.map((m) => [m.id, m.label]));
  const stats = new Map(
    usage.map((u) => [u.promotionId, { count: u._count, total: Number(u._sum.discountAmount ?? 0) }]),
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-white uppercase">Promociones</h1>
        <p className="text-sm text-ink-400">
          Al renovar o dar de alta a un alumno, el sistema sugiere las promociones que le aplican
          y cada cuota guarda cuál se usó.
        </p>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          {rows.length === 0 && (
            <Card>
              <EmptyState
                title="Todavía no hay promociones."
                description="Por ejemplo: 50 % por referido, 3x2 familiar, 20 % en la inscripción de enero."
              />
            </Card>
          )}

          {rows.map((row) => {
            const p = toRule(row);
            const phase = promotionPhase(p, today);
            const st = stats.get(p.id);
            return (
              <Card key={p.id}>
                <div className="flex flex-wrap items-start justify-between gap-3 px-5 py-4">
                  <div className="min-w-0">
                    <p className="font-bold text-white">
                      {p.name}
                      <span className="ml-2 rounded bg-emerald-950 px-1.5 py-0.5 text-xs font-bold text-emerald-300">
                        {promotionBenefit(p)}
                      </span>
                    </p>
                    <p className="text-xs text-ink-400">
                      {PROMOTION_AUDIENCE_LABEL[p.audience]}
                      {p.audience === "SELECTED"
                        ? `: ${p.memberIds.map((id) => memberName.get(id) ?? "?").join(", ")}`
                        : ""}
                      {" · "}
                      {p.planIds.length
                        ? p.planIds.map((id) => planName.get(id)).join(", ")
                        : "todos los planes"}
                    </p>
                    <p className="text-xs text-ink-500">
                      {p.validFrom || p.validUntil
                        ? `${p.validFrom ? `desde el ${ymd(p.validFrom)}` : ""}${p.validFrom && p.validUntil ? " " : ""}${p.validUntil ? `hasta el ${ymd(p.validUntil)}` : ""}`
                        : "sin vencimiento"}
                      {p.firstQuotaOnly ? " · sólo primera cuota" : ""}
                      {p.oncePerMember ? " · una vez por alumno" : ""}
                    </p>
                    {row.description && <p className="mt-0.5 text-xs text-ink-500">{row.description}</p>}
                    <p className="mt-1 text-xs text-ink-300">
                      {st
                        ? `Usada ${st.count} ${st.count === 1 ? "vez" : "veces"} · ${formatMoney(st.total)} descontados`
                        : "Todavía no se usó"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge className={PHASE[phase].className}>{PHASE[phase].label}</Badge>
                    <form action={togglePromotionAction}>
                      <input type="hidden" name="id" value={p.id} />
                      <Button size="sm" variant="secondary">
                        {p.active ? "Desactivar" : "Activar"}
                      </Button>
                    </form>
                    {!st && (
                      <form action={deletePromotionAction}>
                        <input type="hidden" name="id" value={p.id} />
                        <Button size="sm" variant="danger" title="Sólo las que nunca se usaron">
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
                    <PromotionForm
                      promotion={{ ...p, description: row.description }}
                      plans={planOptions}
                      members={members}
                    />
                  </div>
                </details>
              </Card>
            );
          })}

          <Card>
            <CardHeader title="Últimos usos" />
            {recent.length === 0 ? (
              <EmptyState title="Ninguna cuota usó una promoción todavía." />
            ) : (
              <ul className="divide-y divide-ink-800">
                {recent.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 text-sm">
                    <span>
                      <Link href={`/admin/socios/${m.member.id}`} className="font-semibold text-white hover:underline">
                        {m.member.lastName}, {m.member.firstName}
                      </Link>
                      <span className="text-ink-400">
                        {" "}
                        · {m.promotion?.name} en {m.plan.name}
                        {m.promotionReferral
                          ? ` (por ${m.promotionReferral.firstName} ${m.promotionReferral.lastName})`
                          : ""}
                        {m.status === "CANCELLED" ? " · cuota cancelada" : ""}
                      </span>
                    </span>
                    <span className="text-xs text-ink-400">
                      {formatDate(m.createdAt)} · −{formatMoney(m.discountAmount)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <Card className="h-fit">
          <CardHeader title="Nueva promoción" />
          <PromotionForm plans={planOptions} members={members} />
        </Card>
      </div>
    </div>
  );
}
