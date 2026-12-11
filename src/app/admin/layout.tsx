import Link from "next/link";

import { AdminNav, AdminTabBar } from "@/components/admin-nav";
import { Button } from "@/components/ui";
import { logoutAction } from "@/lib/actions/auth";
import { requireUser, ROLE_LABEL, STAFF_ROLES } from "@/lib/auth";
import { getGym } from "@/lib/gym";

export const dynamic = "force-dynamic";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireUser(STAFF_ROLES);
  const gym = await getGym();

  return (
    <div className="min-h-screen bg-ink-950">
      <header className="sticky top-0 z-40 border-b border-ink-800 bg-ink-950/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1600px] items-center justify-between gap-3 px-4 sm:h-16 sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <Link href="/admin" className="flex min-w-0 items-center gap-2.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-600 text-sm font-black text-white">
                {gym.name.charAt(0)}
              </span>
              <span className="truncate text-sm font-black tracking-tight text-white uppercase">
                {gym.name}
              </span>
            </Link>
            <span className="hidden rounded-full bg-ink-800 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-ink-300 uppercase sm:inline-block">
              Panel
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-3">
            <Link
              href="/checkin"
              target="_blank"
              className="hidden text-sm text-ink-400 hover:text-white lg:block"
            >
              Abrir kiosco ↗
            </Link>
            <div className="hidden text-right sm:block">
              <p className="text-sm leading-tight font-semibold text-white">
                {user.name}
              </p>
              <p className="text-[11px] text-ink-500">{ROLE_LABEL[user.role]}</p>
            </div>
            <form action={logoutAction}>
              <Button variant="secondary" size="sm">
                Salir
              </Button>
            </form>
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-[1600px] flex-col gap-6 px-4 py-5 sm:px-5 sm:py-6 lg:flex-row">
        <aside className="hidden lg:block lg:w-56 lg:shrink-0">
          <div className="lg:sticky lg:top-24">
            <AdminNav role={user.role} />
          </div>
        </aside>
        {/* El pb de celular deja lugar para la barra de pestañas fija. */}
        <div className="min-w-0 flex-1 pb-28 lg:pb-16">{children}</div>
      </div>

      <AdminTabBar role={user.role} />
    </div>
  );
}
