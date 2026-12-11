import Link from "next/link";
import { redirect } from "next/navigation";

import { LoginForm } from "@/components/login-form";
import { getSessionUser } from "@/lib/auth";
import { getGym } from "@/lib/gym";

export const dynamic = "force-dynamic";

export const metadata = { title: "Ingresar al panel" };

export default async function LoginPage() {
  const user = await getSessionUser();
  if (user) redirect("/admin");

  const gym = await getGym();

  return (
    <div className="grid min-h-screen place-items-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <p className="text-xs font-semibold tracking-[0.3em] text-brand-400 uppercase">
            {gym.name}
          </p>
          <h1 className="mt-2 text-2xl font-black tracking-tight text-white uppercase">
            Panel de gestión
          </h1>
          <p className="mt-1 text-sm text-ink-400">
            Acceso para dueños, recepción y entrenadores.
          </p>
        </div>

        <LoginForm />

        <p className="mt-6 text-center text-xs text-ink-600">
          <Link href="/" className="hover:text-ink-300">
            Volver al sitio
          </Link>
        </p>
      </div>
    </div>
  );
}
