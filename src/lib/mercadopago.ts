import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Integración con Mercado Pago (Checkout Pro) por su API REST.
 *
 * - "live": hay MP_ACCESS_TOKEN (de producción o de prueba, "TEST-…").
 * - "simulated": sin token y fuera de producción. Los links funcionan y la
 *   página de pago ofrece "simular pago aprobado", para probar el circuito.
 * - "off": producción sin token. No se generan links.
 */
export function mpMode(): "live" | "simulated" | "off" {
  if (process.env.MP_ACCESS_TOKEN) return "live";
  return process.env.NODE_ENV === "production" ? "off" : "simulated";
}

const API = "https://api.mercadopago.com";

async function mp<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${process.env.MP_ACCESS_TOKEN}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as T & { message?: string };
  if (!res.ok) throw new Error(`Mercado Pago: ${data.message ?? `HTTP ${res.status}`}`);
  return data;
}

export async function createPreference(input: {
  linkId: string;
  title: string;
  amount: number;
  payerEmail?: string | null;
  returnUrl: string;
  notificationUrl: string;
  expiresAt: Date;
}) {
  // Mercado Pago rechaza URLs de notificación que no sean públicas (https).
  const publicUrl = input.notificationUrl.startsWith("https://");
  const pref = await mp<{ id: string; init_point: string }>("/checkout/preferences", {
    method: "POST",
    headers: { "X-Idempotency-Key": `pref-${input.linkId}` },
    body: JSON.stringify({
      items: [
        {
          id: input.linkId,
          title: input.title,
          quantity: 1,
          unit_price: Math.round(input.amount * 100) / 100,
          currency_id: "ARS",
        },
      ],
      external_reference: input.linkId,
      ...(input.payerEmail ? { payer: { email: input.payerEmail } } : {}),
      ...(publicUrl ? { notification_url: input.notificationUrl } : {}),
      back_urls: {
        success: input.returnUrl,
        failure: input.returnUrl,
        pending: input.returnUrl,
      },
      ...(input.returnUrl.startsWith("https://") ? { auto_return: "approved" } : {}),
      expires: true,
      expiration_date_to: input.expiresAt.toISOString(),
      statement_descriptor: "CUOTA",
    }),
  });
  return { preferenceId: pref.id, checkoutUrl: pref.init_point };
}

export type MpPayment = {
  id: number;
  status: string;
  transaction_amount: number;
  external_reference: string | null;
  date_approved: string | null;
};

/** Consulta un pago a Mercado Pago: es la única fuente que se toma como cierta. */
export function getPayment(id: string) {
  return mp<MpPayment>(`/v1/payments/${encodeURIComponent(id)}`);
}

/**
 * Verifica la firma de la notificación (header x-signature) si hay
 * MP_WEBHOOK_SECRET. Aun sin firma, el webhook nunca confía en el cuerpo:
 * vuelve a consultar el pago a la API con el token propio.
 */
export function validSignature(req: Request, dataId: string): boolean {
  const secret = process.env.MP_WEBHOOK_SECRET;
  if (!secret) return true;
  const header = req.headers.get("x-signature") ?? "";
  const requestId = req.headers.get("x-request-id") ?? "";
  const parts = Object.fromEntries(
    header.split(",").map((p) => p.trim().split("=") as [string, string]),
  );
  if (!parts.ts || !parts.v1) return false;
  const manifest = `id:${dataId.toLowerCase()};request-id:${requestId};ts:${parts.ts};`;
  const expected = createHmac("sha256", secret).update(manifest).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(parts.v1);
  return a.length === b.length && timingSafeEqual(a, b);
}
