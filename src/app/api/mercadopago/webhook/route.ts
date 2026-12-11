import { getPayment, mpMode, validSignature } from "@/lib/mercadopago";
import { settleLink } from "@/lib/payment-links";

export const dynamic = "force-dynamic";

/**
 * Notificaciones de Mercado Pago. No se confía en el contenido: con el id
 * recibido se consulta el pago a la API y sólo se registra si está aprobado
 * y corresponde a un link nuestro. Siempre responde 200 rápido para que
 * Mercado Pago no reintente de más (salvo error interno, que sí conviene reintentar).
 */
export async function POST(req: Request) {
  if (mpMode() !== "live") return new Response("ok");

  const url = new URL(req.url);
  const body = (await req.json().catch(() => ({}))) as {
    type?: string;
    action?: string;
    data?: { id?: string | number };
  };
  const type = body.type ?? url.searchParams.get("type") ?? url.searchParams.get("topic");
  const dataId = String(body.data?.id ?? url.searchParams.get("data.id") ?? url.searchParams.get("id") ?? "");
  if (type !== "payment" || !dataId) return new Response("ok");
  if (!validSignature(req, dataId)) return new Response("firma inválida", { status: 401 });

  try {
    const payment = await getPayment(dataId);
    if (payment.status === "approved" && payment.external_reference) {
      await settleLink(payment.external_reference, {
        externalId: `mp:${payment.id}`,
        amount: payment.transaction_amount,
      });
    }
  } catch (e) {
    console.error("[mercadopago] webhook", e);
    return new Response("error", { status: 500 });
  }
  return new Response("ok");
}
