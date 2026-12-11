import "server-only";

import type { PaymentMethod, Prisma } from "@prisma/client";

import { getGym } from "./gym";
import { prisma } from "./prisma";
import { toNumber } from "./utils";

// Inventario y ventas. El stock vive en las variantes y cada cambio deja un
// movimiento; una venta descuenta stock y genera un pago (o un cargo si queda
// a cuenta de un alumno), así suma a la caja, a la deuda y a los informes.

export const MERCHANDISE_CATEGORY = "Mercadería";
export const DEFAULT_VARIANT = "Único";

export const STOCK_REASON_LABEL = {
  SALE: "Venta",
  RESTOCK: "Ingreso",
  ADJUST: "Ajuste",
  RETURN: "Anulación de venta",
} as const;

export async function listProducts(includeInactive = true) {
  const gym = await getGym();
  return prisma.product.findMany({
    where: { gymId: gym.id, ...(includeInactive ? {} : { active: true }) },
    include: { variants: { orderBy: [{ sortOrder: "asc" }, { name: "asc" }] } },
    orderBy: [{ active: "desc" }, { category: "asc" }, { name: "asc" }],
  });
}

export const variantPrice = (product: { price: unknown }, variant: { price: unknown }) =>
  variant.price != null ? toNumber(variant.price) : toNumber(product.price);

/** Variantes activas con stock en el mínimo o por debajo. */
export function lowStock(products: Awaited<ReturnType<typeof listProducts>>) {
  return products
    .filter((p) => p.active)
    .flatMap((p) =>
      p.variants
        .filter((v) => v.active && v.stock <= p.minStock)
        .map((v) => ({ product: p.name, variant: v.name, stock: v.stock, min: p.minStock })),
    );
}

export function saleConcept(items: { productName: string; variantName: string; qty: number }[]) {
  const text = items
    .map((i) => `${i.qty > 1 ? `${i.qty}× ` : ""}${i.productName}${i.variantName !== DEFAULT_VARIANT ? ` (${i.variantName})` : ""}`)
    .join(", ");
  return `Venta: ${text}`.slice(0, 190);
}

export type CartLine = { variantId: string; qty: number; unitPrice: number };

/**
 * Registra una venta en una transacción. El stock se descuenta con una
 * condición (stock >= cantidad), así dos ventas simultáneas nunca dejan el
 * stock negativo.
 */
export async function createSale(input: {
  gymId: string;
  lines: CartLine[];
  memberId: string | null;
  customerName: string | null;
  method: PaymentMethod;
  onAccount: boolean;
  notes: string | null;
  userId: string;
}) {
  const ids = [...new Set(input.lines.map((l) => l.variantId))];
  const variants = await prisma.productVariant.findMany({
    where: { id: { in: ids }, product: { gymId: input.gymId } },
    include: { product: true },
  });
  const byId = new Map(variants.map((v) => [v.id, v]));
  const items = input.lines.map((l) => {
    const v = byId.get(l.variantId);
    if (!v) throw new Error("Un producto del carrito ya no existe.");
    if (!v.active || !v.product.active) throw new Error(`«${v.product.name}» no está a la venta.`);
    return {
      variantId: v.id,
      productName: v.product.name,
      variantName: v.name,
      qty: l.qty,
      unitPrice: l.unitPrice,
      unitCost: toNumber(v.product.cost),
    };
  });
  const total = Math.round(items.reduce((acc, i) => acc + i.qty * i.unitPrice, 0) * 100) / 100;
  const cost = Math.round(items.reduce((acc, i) => acc + i.qty * i.unitCost, 0) * 100) / 100;
  const concept = saleConcept(items);

  return prisma.$transaction(async (tx) => {
    for (const i of items) {
      const r = await tx.productVariant.updateMany({
        where: { id: i.variantId, stock: { gte: i.qty } },
        data: { stock: { decrement: i.qty } },
      });
      if (r.count === 0) {
        const v = byId.get(i.variantId)!;
        throw new Error(
          `No hay stock suficiente de «${i.productName}${i.variantName !== DEFAULT_VARIANT ? ` (${i.variantName})` : ""}»: quedan ${v.stock}.`,
        );
      }
    }

    let paymentId: string | null = null;
    let chargeId: string | null = null;
    if (total > 0 && input.onAccount && input.memberId) {
      const charge = await tx.charge.create({
        data: { gymId: input.gymId, memberId: input.memberId, concept, amount: total, createdById: input.userId },
      });
      chargeId = charge.id;
    } else if (total > 0) {
      const payment = await tx.payment.create({
        data: {
          gymId: input.gymId,
          memberId: input.memberId,
          amount: total,
          method: input.method,
          concept,
          createdById: input.userId,
        },
      });
      paymentId = payment.id;
    }

    const sale = await tx.sale.create({
      data: {
        gymId: input.gymId,
        memberId: input.memberId,
        customerName: input.memberId ? null : input.customerName,
        total,
        cost,
        method: input.onAccount ? null : input.method,
        paymentId,
        chargeId,
        notes: input.notes,
        createdById: input.userId,
        items: { create: items },
      },
    });
    await tx.stockMovement.createMany({
      data: items.map((i) => ({
        gymId: input.gymId,
        variantId: i.variantId,
        qty: -i.qty,
        reason: "SALE" as const,
        saleId: sale.id,
        createdById: input.userId,
      })),
    });
    return { sale, paymentId };
  });
}

/**
 * Anula una venta: devuelve el stock, borra el pago (o anula el cargo si
 * quedó a cuenta) y borra la venta. Los movimientos de stock quedan.
 */
export async function cancelSale(gymId: string, saleId: string, userId: string, tx?: Prisma.TransactionClient) {
  const run = async (db: Prisma.TransactionClient) => {
    const sale = await db.sale.findFirst({ where: { id: saleId, gymId }, include: { items: true } });
    if (!sale) return null;
    for (const i of sale.items) {
      if (!i.variantId) continue;
      await db.productVariant.update({ where: { id: i.variantId }, data: { stock: { increment: i.qty } } });
      await db.stockMovement.create({
        data: {
          gymId,
          variantId: i.variantId,
          qty: i.qty,
          reason: "RETURN",
          note: `Venta del ${sale.createdAt.toISOString().slice(0, 10)} anulada`,
          createdById: userId,
        },
      });
    }
    if (sale.paymentId) await db.payment.deleteMany({ where: { id: sale.paymentId } });
    if (sale.chargeId) await db.charge.updateMany({ where: { id: sale.chargeId }, data: { cancelled: true } });
    await db.sale.delete({ where: { id: sale.id } });
    return sale;
  };
  return tx ? run(tx) : prisma.$transaction(run);
}

/** Ventas de un período, con margen y productos más vendidos. */
export async function salesOfPeriod(gymId: string, range: { gte: Date; lt: Date }) {
  const sales = await prisma.sale.findMany({
    where: { gymId, createdAt: range },
    include: {
      items: true,
      member: { select: { id: true, firstName: true, lastName: true } },
      createdBy: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  const total = sales.reduce((acc, s) => acc + toNumber(s.total), 0);
  const cost = sales.reduce((acc, s) => acc + toNumber(s.cost), 0);
  const units = sales.reduce((acc, s) => acc + s.items.reduce((a, i) => a + i.qty, 0), 0);
  const top = new Map<string, { name: string; qty: number; amount: number }>();
  for (const s of sales)
    for (const i of s.items) {
      const t = top.get(i.productName) ?? { name: i.productName, qty: 0, amount: 0 };
      t.qty += i.qty;
      t.amount += i.qty * toNumber(i.unitPrice);
      top.set(i.productName, t);
    }
  return {
    sales,
    total,
    cost,
    margin: total - cost,
    units,
    onAccount: sales.filter((s) => s.chargeId).reduce((acc, s) => acc + toNumber(s.total), 0),
    top: [...top.values()].sort((a, b) => b.amount - a.amount).slice(0, 8),
  };
}
