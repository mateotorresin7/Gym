"use server";

import { revalidatePath } from "next/cache";

import { mpMode } from "../mercadopago";
import { settleLink } from "../payment-links";
import { prisma } from "../prisma";
import { toNumber } from "../utils";
import { str } from "./types";

/**
 * Sólo en modo de prueba (sin token de Mercado Pago y fuera de producción):
 * simula que Mercado Pago aprobó el pago, para probar el circuito completo.
 */
export async function simulatePaymentAction(form: FormData) {
  if (mpMode() !== "simulated") return;
  const token = str(form, "token");
  const link = await prisma.paymentLink.findUnique({ where: { token } });
  if (!link || link.status === "PAID") return;
  await settleLink(link.id, { externalId: `sim:${link.id}`, amount: toNumber(link.amount) });
  revalidatePath(`/pagar/${token}`);
}
