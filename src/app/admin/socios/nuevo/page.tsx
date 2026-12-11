import Link from "next/link";

import { MemberForm } from "@/components/member-form";
import { requireUser, STAFF_ROLES } from "@/lib/auth";
import { getGym } from "@/lib/gym";
import { toPlanOption } from "@/lib/plans";
import { offerablePromotions } from "@/lib/promotion-service";
import { prisma } from "@/lib/prisma";
import { toDateInput } from "@/lib/utils";
import { listDisciplines, listPlans, memberOptions, staffOptions } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function NuevoSocioPage({
  searchParams,
}: {
  searchParams: Promise<{ lead?: string }>;
}) {
  await requireUser(STAFF_ROLES);
  const gym = await getGym();
  const { lead: leadId } = await searchParams;
  // Conversión de una clase de prueba: los datos ya cargados pasan al formulario.
  const lead = leadId
    ? await prisma.lead.findFirst({ where: { id: leadId, gymId: gym.id, memberId: null } })
    : null;
  const [plans, disciplines, members, staff, promotions] = await Promise.all([
    listPlans(true),
    listDisciplines(true),
    memberOptions(),
    staffOptions(),
    offerablePromotions(gym.id),
  ]);

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <Link href="/admin/socios" className="text-xs text-ink-500 hover:text-white">
          ← Volver a alumnos
        </Link>
        <h1 className="mt-1 text-2xl font-black tracking-tight text-white uppercase">
          {lead ? `Inscribir a ${lead.firstName} ${lead.lastName}` : "Nuevo alumno"}
        </h1>
        {lead && (
          <p className="text-sm text-ink-400">
            Datos tomados de su clase de prueba. Completá el DNI si falta, elegí el plan y listo.
          </p>
        )}
      </div>

      <MemberForm
        plans={plans.map(toPlanOption)}
        disciplines={disciplines.map((d) => ({ id: d.id, name: d.name }))}
        members={members}
        staff={staff}
        promotions={promotions}
        today={toDateInput(new Date())}
        leadId={lead?.id}
        member={
          lead
            ? {
                dni: lead.dni ?? "",
                firstName: lead.firstName,
                lastName: lead.lastName,
                email: lead.email,
                phone: lead.phone,
                birthDate: lead.birthDate ? lead.birthDate.toISOString() : null,
                referralSource: lead.referralSource,
                referralDetail: lead.referralDetail,
                notes: lead.notes,
              }
            : undefined
        }
      />
    </div>
  );
}
