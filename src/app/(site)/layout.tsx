import Link from "next/link";

import { SiteHeader } from "@/components/site-header";
import { getGym } from "@/lib/gym";

export default async function SiteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const gym = await getGym();

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader gymName={gym.name} />
      <main className="flex-1">{children}</main>

      <footer id="contacto" className="border-t border-ink-800 bg-ink-950">
        <div className="container-page grid gap-10 py-14 md:grid-cols-4">
          <div className="md:col-span-2">
            <p className="text-lg font-black tracking-tight text-white uppercase">
              {gym.name}
            </p>
            <p className="mt-2 max-w-sm text-sm text-ink-400">
              {gym.tagline ?? "Entrenamiento, comunidad y resultados."}
            </p>
            {gym.whatsapp && (
              <a
                href={`https://wa.me/${gym.whatsapp}`}
                target="_blank"
                rel="noreferrer"
                className="mt-4 inline-flex items-center gap-2 rounded-lg bg-emerald-600/15 px-3 py-2 text-sm font-semibold text-emerald-300 ring-1 ring-emerald-600/30 ring-inset hover:bg-emerald-600/25"
              >
                Escribinos por WhatsApp
              </a>
            )}
          </div>

          <div>
            <p className="label">Visitanos</p>
            <ul className="space-y-1 text-sm text-ink-300">
              {gym.address && <li>{gym.address}</li>}
              {gym.phone && <li>{gym.phone}</li>}
              {gym.email && <li>{gym.email}</li>}
              {gym.instagram && (
                <li>
                  <a
                    href={`https://instagram.com/${gym.instagram}`}
                    target="_blank"
                    rel="noreferrer"
                    className="hover:text-white"
                  >
                    @{gym.instagram}
                  </a>
                </li>
              )}
            </ul>
          </div>

          <div>
            <p className="label">Accesos</p>
            <ul className="space-y-1 text-sm text-ink-300">
              <li>
                <Link href="/clases" className="hover:text-white">
                  Horarios y reservas
                </Link>
              </li>
              <li>
                <Link href="/checkin" className="hover:text-white">
                  Registrar asistencia
                </Link>
              </li>
              <li>
                <Link href="/login" className="hover:text-white">
                  Panel del staff
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="border-t border-ink-900 py-5">
          <p className="container-page text-xs text-ink-600">
            © {new Date().getFullYear()} {gym.name}. Gestionado con GymCore.
          </p>
        </div>
      </footer>
    </div>
  );
}
