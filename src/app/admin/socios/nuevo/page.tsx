import Link from "next/link";

import { MemberForm } from "@/components/member-form";
import { requireUser, STAFF_ROLES } from "@/lib/auth";
import { toPlanOption } from "@/lib/plans";
import { listDisciplines, listPlans, memberOptions, staffOptions } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function NuevoSocioPage() {
  await requireUser(STAFF_ROLES);
  const [plans, disciplines, members, staff] = await Promise.all([
    listPlans(true),
    listDisciplines(true),
    memberOptions(),
    staffOptions(),
  ]);

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <Link href="/admin/socios" className="text-xs text-ink-500 hover:text-white">
          ← Volver a alumnos
        </Link>
        <h1 className="mt-1 text-2xl font-black tracking-tight text-white uppercase">
          Nuevo alumno
        </h1>
      </div>

      <MemberForm
        plans={plans.map(toPlanOption)}
        disciplines={disciplines.map((d) => ({ id: d.id, name: d.name }))}
        members={members}
        staff={staff}
      />
    </div>
  );
}
