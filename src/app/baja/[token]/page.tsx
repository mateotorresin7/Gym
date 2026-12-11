import { revalidatePath } from "next/cache";

import { memberIdFromUnsubscribeToken } from "@/lib/email";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const metadata = { title: "Darse de baja", robots: { index: false } };

/**
 * Baja de promociones. Se confirma con un botón (POST) y no al abrir el link:
 * los antivirus de correo abren los links solos y darían de baja a la gente.
 */
async function unsubscribe(form: FormData) {
  "use server";
  const token = String(form.get("token") ?? "");
  const id = memberIdFromUnsubscribeToken(token);
  if (!id) return;
  const optOut = form.get("resubscribe") !== "1";
  await prisma.member.updateMany({ where: { id }, data: { marketingOptOut: optOut } });
  revalidatePath(`/baja/${token}`);
}

export default async function UnsubscribePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const id = memberIdFromUnsubscribeToken(token);
  const member = id
    ? await prisma.member.findUnique({
        where: { id },
        select: { firstName: true, marketingOptOut: true, gym: { select: { name: true } } },
      })
    : null;

  return (
    <main className="grid min-h-screen place-items-center bg-ink-950 px-4">
      <div className="card w-full max-w-md space-y-4 p-6 text-center">
        {!member ? (
          <p className="text-ink-300">El link no es válido.</p>
        ) : (
          <>
            <p className="text-xs font-bold tracking-[0.3em] text-brand-400 uppercase">{member.gym.name}</p>
            {member.marketingOptOut ? (
              <>
                <h1 className="text-lg font-bold text-white">Listo, {member.firstName}</h1>
                <p className="text-sm text-ink-300">
                  No vas a recibir más promociones ni novedades. Los avisos de tu cuota siguen llegando.
                </p>
                <form action={unsubscribe}>
                  <input type="hidden" name="token" value={token} />
                  <input type="hidden" name="resubscribe" value="1" />
                  <button className="text-xs text-ink-500 hover:text-white">Me arrepentí: quiero seguir recibiéndolas</button>
                </form>
              </>
            ) : (
              <>
                <h1 className="text-lg font-bold text-white">¿Dejar de recibir promociones?</h1>
                <p className="text-sm text-ink-300">
                  {member.firstName}, vas a dejar de recibir promociones y novedades. Los avisos de tu cuota
                  siguen llegando.
                </p>
                <form action={unsubscribe}>
                  <input type="hidden" name="token" value={token} />
                  <button className="w-full rounded-xl bg-brand-600 px-5 py-3 font-bold text-white hover:bg-brand-500">
                    Darme de baja
                  </button>
                </form>
              </>
            )}
          </>
        )}
      </div>
    </main>
  );
}
