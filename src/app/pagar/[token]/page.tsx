import { notFound } from "next/navigation";

import { simulatePaymentAction } from "@/lib/actions/public-pay";
import { getPayment, mpMode } from "@/lib/mercadopago";
import { settleLink } from "@/lib/payment-links";
import { prisma } from "@/lib/prisma";
import { formatDate, formatMoney } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pagar cuota", robots: { index: false } };

export default async function PayPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ payment_id?: string; collection_id?: string; status?: string }>;
}) {
  const { token } = await params;
  const sp = await searchParams;

  const load = () =>
    prisma.paymentLink.findUnique({
      where: { token },
      include: { gym: true, member: { select: { firstName: true } } },
    });
  let found = await load();
  if (!found) notFound();

  // Al volver de Mercado Pago se confirma el pago consultando la API (por si
  // la notificación todavía no llegó). Nunca se confía en los parámetros.
  const mpId = sp.payment_id ?? sp.collection_id;
  if (found.status !== "PAID" && mpId && /^\d+$/.test(mpId) && mpMode() === "live") {
    try {
      const p = await getPayment(mpId);
      if (p.status === "approved" && p.external_reference === found.id) {
        await settleLink(found.id, { externalId: `mp:${p.id}`, amount: p.transaction_amount });
        found = (await load()) ?? found;
      }
    } catch {
      // Si Mercado Pago no responde, queda el aviso de "procesando".
    }
  }

  const link = found;
  const expired = link.status === "PENDING" && link.expiresAt < new Date();
  const processing = link.status !== "PAID" && (sp.status === "approved" || sp.status === "pending" || sp.status === "in_process");

  return (
    <main className="grid min-h-screen place-items-center bg-ink-950 px-4 py-10">
      <div className="w-full max-w-md">
        <p className="mb-6 text-center text-xs font-bold tracking-[0.3em] text-brand-400 uppercase">
          {link.gym.name}
        </p>
        <div className="card space-y-5 p-6 text-center">
          <div>
            <p className="text-sm text-ink-400">Hola, {link.member.firstName}</p>
            <h1 className="mt-1 text-xl font-black text-white">{link.title}</h1>
            <p className="mt-3 text-4xl font-black text-white">{formatMoney(link.amount)}</p>
          </div>

          {link.status === "PAID" ? (
            <div className="rounded-xl bg-emerald-500/15 p-4 text-emerald-300 ring-1 ring-emerald-500/30">
              <p className="font-bold">¡Pago recibido!</p>
              <p className="mt-1 text-sm">
                {link.paidAt ? `Acreditado el ${formatDate(link.paidAt)}. ` : ""}
                Te mandamos la confirmación por correo.
              </p>
            </div>
          ) : link.status === "CANCELLED" ? (
            <p className="rounded-xl bg-ink-850 p-4 text-sm text-ink-300">
              Este link fue anulado. Pedí uno nuevo en recepción.
            </p>
          ) : expired ? (
            <p className="rounded-xl bg-ink-850 p-4 text-sm text-ink-300">
              Este link venció el {formatDate(link.expiresAt)}. Pedí uno nuevo en recepción.
            </p>
          ) : (
            <>
              {processing && (
                <p className="rounded-xl bg-amber-500/15 p-3 text-sm text-amber-300 ring-1 ring-amber-500/30">
                  Estamos esperando la confirmación de Mercado Pago. Puede tardar unos minutos:
                  te avisamos por correo.
                </p>
              )}
              {mpMode() === "live" && link.checkoutUrl ? (
                <a
                  href={link.checkoutUrl}
                  className="block rounded-xl bg-[#009ee3] px-5 py-3.5 font-bold text-white hover:brightness-110"
                >
                  Pagar con Mercado Pago
                </a>
              ) : mpMode() === "simulated" ? (
                <form action={simulatePaymentAction} className="space-y-2">
                  <input type="hidden" name="token" value={token} />
                  <button className="w-full rounded-xl bg-[#009ee3] px-5 py-3.5 font-bold text-white hover:brightness-110">
                    Simular pago aprobado
                  </button>
                  <p className="text-xs text-ink-500">
                    Modo de prueba: Mercado Pago no está configurado todavía.
                  </p>
                </form>
              ) : (
                <p className="text-sm text-ink-400">El pago online no está disponible. Pagá en recepción.</p>
              )}
              <p className="text-xs text-ink-500">
                Link válido hasta el {formatDate(link.expiresAt)}.
              </p>
            </>
          )}
        </div>
        <p className="mt-6 text-center text-xs text-ink-600">
          Este pago es un aviso interno de la academia, no una factura.
        </p>
      </div>
    </main>
  );
}
