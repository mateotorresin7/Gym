import { GymForm, UserForm } from "@/components/settings-forms";
import { Badge, Button, buttonClass, Card, CardHeader } from "@/components/ui";
import { toggleUserAction } from "@/lib/actions/settings";
import { requireUser, ROLE_LABEL } from "@/lib/auth";
import { getGym } from "@/lib/gym";
import { listStaff } from "@/lib/queries";
import { formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function EquipoPage() {
  const current = await requireUser(["OWNER"]);
  const [staff, gym] = await Promise.all([listStaff(), getGym()]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-white uppercase">
          Equipo y gimnasio
        </h1>
        <p className="text-sm text-ink-400">
          Usuarios del panel y datos que se muestran en el sitio público.
        </p>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          {staff.map((u) => (
            <Card key={u.id}>
              <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div>
                  <p className="font-bold text-white">
                    {u.name}
                    {u.id === current.id && (
                      <span className="ml-2 text-xs font-medium text-ink-500">(vos)</span>
                    )}
                  </p>
                  <p className="text-xs text-ink-500">
                    {u.email} ·{" "}
                    {u.lastLoginAt
                      ? `último ingreso ${formatDateTime(u.lastLoginAt)}`
                      : "nunca ingresó"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge>{ROLE_LABEL[u.role]}</Badge>
                  <Badge
                    className={
                      u.active
                        ? "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30"
                        : "bg-rose-500/15 text-rose-300 ring-rose-500/30"
                    }
                  >
                    {u.active ? "Activo" : "Bloqueado"}
                  </Badge>
                  {u.id !== current.id && (
                    <form action={toggleUserAction}>
                      <input type="hidden" name="id" value={u.id} />
                      <Button size="sm" variant="secondary">
                        {u.active ? "Bloquear" : "Reactivar"}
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
                  <UserForm
                    user={{
                      id: u.id,
                      name: u.name,
                      email: u.email,
                      role: u.role,
                      phone: u.phone,
                      bio: u.bio,
                      avatarUrl: u.avatarUrl,
                      active: u.active,
                    }}
                  />
                </div>
              </details>
            </Card>
          ))}
        </div>

        <Card className="h-fit">
          <CardHeader title="Nuevo usuario" />
          <UserForm />
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Datos del gimnasio"
          description="Se usan en la landing, el pie de página y el kiosco."
        />
        <GymForm
          gym={{
            name: gym.name,
            tagline: gym.tagline,
            address: gym.address,
            phone: gym.phone,
            email: gym.email,
            instagram: gym.instagram,
            whatsapp: gym.whatsapp,
            logoUrl: gym.logoUrl,
            heroUrl: gym.heroUrl,
            allowOverdueCheckIn: gym.allowOverdueCheckIn,
          }}
        />
      </Card>

      <Card>
        <CardHeader
          title="Respaldo"
          description="Una copia de todo el sistema: alumnos, cuotas, pagos, asistencias, gastos, ventas, inventario y fotos."
        />
        <div className="flex flex-wrap items-center gap-4 p-5">
          {/* <a> y no <Link>: es una descarga, y Link la pediría de antemano. */}
          <a href="/admin/respaldo" className={buttonClass({ variant: "secondary" })}>
            Descargar respaldo
          </a>
          <p className="max-w-xl text-xs text-ink-500">
            Puede tardar unos segundos. Hacelo una vez por semana y guardalo en un pendrive o en tu
            nube: tiene datos personales de los alumnos, así que no lo compartas.
          </p>
        </div>
      </Card>
    </div>
  );
}
