import { PublicTrialForm } from "@/components/lead-forms";
import { getGym } from "@/lib/gym";
import { toTrialSlots, upcomingTrialSessions } from "@/lib/leads";
import { listDisciplines } from "@/lib/queries";

export const dynamic = "force-dynamic";

export const metadata = { title: "Clase de prueba" };

export default async function PruebaPage() {
  const gym = await getGym();
  const [sessions, disciplines] = await Promise.all([upcomingTrialSessions(gym.id), listDisciplines(true)]);

  return (
    <div className="container-page py-14">
      <div className="mx-auto max-w-2xl">
        <p className="label">Primera vez</p>
        <h1 className="text-4xl font-black tracking-tight text-white uppercase">Tu clase de prueba</h1>
        <p className="mt-3 text-sm text-ink-400">
          Vení a conocer {gym.name}. Elegí la disciplina y el día que te quede cómodo; si no sabés
          cuál, dejanos tus datos y te ayudamos a elegir. No hace falta experiencia.
        </p>
        <div className="mt-8 rounded-2xl bg-ink-900 p-5 ring-1 ring-ink-800 sm:p-6">
          <PublicTrialForm
            disciplines={disciplines.map((d) => ({ id: d.id, name: d.name }))}
            slots={toTrialSlots(sessions)}
          />
        </div>
      </div>
    </div>
  );
}
