import Link from "next/link";

import { MemberImporter } from "@/components/member-importer";
import { MANAGER_ROLES, requireUser } from "@/lib/auth";
import { listPlans } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function ImportarSociosPage() {
  await requireUser(MANAGER_ROLES);
  const plans = await listPlans();

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <Link href="/admin/socios" className="text-xs text-ink-500 hover:text-white">
          ← Volver a alumnos
        </Link>
        <h1 className="mt-1 text-2xl font-black tracking-tight text-white uppercase">
          Importar socios
        </h1>
        <p className="text-sm text-ink-400">
          Traé la base de socios desde el Excel o el sistema que usabas antes. Si el
          archivo incluye la fecha de vencimiento de cada cuota, los socios entran
          directamente con su estado al día.
        </p>
      </div>

      <MemberImporter plans={plans.map((p) => ({ id: p.id, name: p.name }))} />
    </div>
  );
}
