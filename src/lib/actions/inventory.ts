"use server";

import { revalidatePath } from "next/cache";
import type { PaymentMethod } from "@prisma/client";

import { MANAGER_ROLES, requireUser, STAFF_ROLES } from "../auth";
import { getGym } from "../gym";
import { cancelSale, createSale, DEFAULT_VARIANT, MERCHANDISE_CATEGORY, type CartLine } from "../inventory";
import { prisma } from "../prisma";
import { bool, done, fail, num, optStr, str, type ActionState } from "./types";

function revalidate() {
  revalidatePath("/admin/inventario");
  revalidatePath("/admin/ventas");
}

/** "S, M, L" o una por línea → nombres de variante sin repetir. */
function parseVariantNames(raw: string) {
  const names = raw
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);
  return [...new Set(names)].slice(0, 40);
}

export async function saveProductAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const id = optStr(form, "id");
  const name = str(form, "name");
  const price = num(form, "price");
  const costRaw = str(form, "cost");
  const cost = costRaw ? num(form, "cost") : null;
  const minStock = Math.max(Math.round(num(form, "minStock", 2)), 0);
  if (!name) return fail("El nombre es obligatorio.");
  if (price <= 0) return fail("Indicá el precio de venta.");
  if (cost != null && cost < 0) return fail("El costo no puede ser negativo.");

  const data = {
    name,
    category: optStr(form, "category"),
    description: optStr(form, "description"),
    price,
    cost,
    minStock,
    active: id ? bool(form, "active") : true,
  };

  try {
    if (id) {
      const existing = await prisma.product.findFirst({ where: { id, gymId: gym.id } });
      if (!existing) return fail("El producto no existe.");
      await prisma.product.update({ where: { id }, data });
    } else {
      // Talles / modelos con su stock inicial ("M:5"). Sin variantes → «Único».
      const names = parseVariantNames(str(form, "variants"));
      const initial = Math.max(Math.round(num(form, "initialStock")), 0);
      const variants = (names.length ? names : [DEFAULT_VARIANT]).map((n, i) => {
        const [vName, qty] = n.split(":").map((x) => x.trim());
        const stock = qty !== undefined && /^\d+$/.test(qty) ? Number(qty) : names.length ? 0 : initial;
        return { name: vName || DEFAULT_VARIANT, stock, sortOrder: i };
      });
      const user = await requireUser(MANAGER_ROLES);
      await prisma.$transaction(async (tx) => {
        const product = await tx.product.create({
          data: { ...data, gymId: gym.id, variants: { create: variants } },
          include: { variants: true },
        });
        const initialMoves = product.variants.filter((v) => v.stock > 0);
        if (initialMoves.length)
          await tx.stockMovement.createMany({
            data: initialMoves.map((v) => ({
              gymId: gym.id,
              variantId: v.id,
              qty: v.stock,
              reason: "RESTOCK" as const,
              unitCost: cost,
              note: "Stock inicial",
              createdById: user.id,
            })),
          });
      });
    }
  } catch (e) {
    if (e instanceof Error && /Unique constraint/i.test(e.message))
      return fail("Ya existe un producto (o un talle) con ese nombre.");
    throw e;
  }
  revalidate();
  return done(id ? "Producto guardado." : "Producto creado.");
}

export async function addVariantAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const product = await prisma.product.findFirst({ where: { id: str(form, "productId"), gymId: gym.id }, include: { variants: true } });
  if (!product) return fail("El producto no existe.");
  const name = str(form, "name");
  const stock = Math.max(Math.round(num(form, "stock")), 0);
  const priceRaw = str(form, "price");
  if (!name) return fail("Escribí el talle o modelo.");
  try {
    await prisma.$transaction(async (tx) => {
      const v = await tx.productVariant.create({
        data: {
          productId: product.id,
          name,
          stock,
          price: priceRaw ? num(form, "price") : null,
          sortOrder: product.variants.length,
        },
      });
      if (stock > 0)
        await tx.stockMovement.create({
          data: { gymId: gym.id, variantId: v.id, qty: stock, reason: "RESTOCK", note: "Stock inicial", createdById: user.id },
        });
    });
  } catch {
    return fail("Ese talle ya existe en el producto.");
  }
  revalidate();
  return done("Talle agregado.");
}

export async function toggleVariantAction(form: FormData) {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const v = await prisma.productVariant.findFirst({ where: { id: str(form, "id"), product: { gymId: gym.id } } });
  if (!v) return;
  await prisma.productVariant.update({ where: { id: v.id }, data: { active: !v.active } });
  revalidate();
}

/**
 * Ingreso de mercadería o ajuste de stock. El ingreso puede cargarse además
 * como gasto (categoría «Mercadería»), así entra en el resultado neto.
 */
export async function moveStockAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const variant = await prisma.productVariant.findFirst({
    where: { id: str(form, "variantId"), product: { gymId: gym.id } },
    include: { product: true },
  });
  if (!variant) return fail("El producto no existe.");
  const mode = str(form, "mode"); // "restock" | "count"
  const note = optStr(form, "note");

  if (mode === "count") {
    const counted = Math.round(num(form, "qty", -1));
    if (counted < 0) return fail("Indicá cuántas unidades hay.");
    const delta = counted - variant.stock;
    if (delta === 0) return done("El stock ya era ese.");
    await prisma.$transaction([
      prisma.productVariant.update({ where: { id: variant.id }, data: { stock: counted } }),
      prisma.stockMovement.create({
        data: { gymId: gym.id, variantId: variant.id, qty: delta, reason: "ADJUST", note: note ?? "Conteo", createdById: user.id },
      }),
    ]);
    revalidate();
    return done(`Stock ajustado a ${counted} (${delta > 0 ? "+" : ""}${delta}).`);
  }

  const qty = Math.round(num(form, "qty"));
  if (qty <= 0) return fail("Indicá cuántas unidades entraron.");
  const unitCostRaw = str(form, "unitCost");
  const unitCost = unitCostRaw ? num(form, "unitCost") : variant.product.cost != null ? Number(variant.product.cost) : null;
  const asExpense = bool(form, "asExpense");
  if (asExpense && !unitCost) return fail("Para cargarlo como gasto, indicá el costo por unidad.");

  await prisma.$transaction(async (tx) => {
    let expenseId: string | null = null;
    if (asExpense && unitCost) {
      const category =
        (await tx.expenseCategory.findFirst({ where: { gymId: gym.id, name: MERCHANDISE_CATEGORY } })) ??
        (await tx.expenseCategory.create({
          data: { gymId: gym.id, name: MERCHANDISE_CATEGORY, sortOrder: await tx.expenseCategory.count({ where: { gymId: gym.id } }) },
        }));
      const expense = await tx.expense.create({
        data: {
          gymId: gym.id,
          categoryId: category.id,
          description: `${qty}× ${variant.product.name}${variant.name !== DEFAULT_VARIANT ? ` (${variant.name})` : ""}`,
          amount: Math.round(qty * unitCost * 100) / 100,
          date: new Date(),
          status: "PAID",
          paidAt: new Date(),
          method: (str(form, "method") || "TRANSFER") as PaymentMethod,
          notes: note,
          createdById: user.id,
        },
      });
      expenseId = expense.id;
    }
    await tx.productVariant.update({ where: { id: variant.id }, data: { stock: { increment: qty } } });
    await tx.stockMovement.create({
      data: { gymId: gym.id, variantId: variant.id, qty, reason: "RESTOCK", unitCost, expenseId, note, createdById: user.id },
    });
  });
  revalidate();
  revalidatePath("/admin/gastos");
  return done(`Ingresaron ${qty} unidades${asExpense ? " y se cargó el gasto" : ""}.`);
}

// ------------------------------------------------------------------- Ventas

export async function createSaleAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser(STAFF_ROLES);
  const gym = await getGym();

  let lines: CartLine[];
  try {
    const raw = JSON.parse(str(form, "cart") || "[]") as unknown[];
    lines = raw
      .map((r) => r as Record<string, unknown>)
      .map((r) => ({ variantId: String(r.variantId), qty: Math.round(Number(r.qty)), unitPrice: Number(r.unitPrice) }))
      .filter((l) => l.variantId && l.qty > 0 && Number.isFinite(l.unitPrice) && l.unitPrice >= 0);
  } catch {
    return fail("El carrito no es válido. Recargá la página.");
  }
  if (!lines.length) return fail("Agregá al menos un producto.");
  if (lines.length > 50) return fail("Demasiados productos en una venta.");

  const memberId = optStr(form, "memberId");
  if (memberId) {
    const ok = await prisma.member.count({ where: { id: memberId, gymId: gym.id } });
    if (!ok) return fail("El alumno no existe.");
  }
  const onAccount = bool(form, "onAccount");
  if (onAccount && !memberId) return fail("Para dejarlo a cuenta, elegí el alumno.");

  try {
    await createSale({
      gymId: gym.id,
      lines,
      memberId,
      customerName: optStr(form, "customerName"),
      method: (str(form, "method") || "CASH") as PaymentMethod,
      onAccount,
      notes: optStr(form, "notes"),
      userId: user.id,
    });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "No se pudo registrar la venta.");
  }
  revalidate();
  revalidatePath("/admin/pagos");
  if (memberId) revalidatePath(`/admin/socios/${memberId}`);
  return done(onAccount ? "Venta registrada: quedó en la deuda del alumno." : "Venta registrada.");
}

export async function cancelSaleAction(form: FormData) {
  const user = await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const sale = await cancelSale(gym.id, str(form, "id"), user.id);
  revalidate();
  revalidatePath("/admin/pagos");
  if (sale?.memberId) revalidatePath(`/admin/socios/${sale.memberId}`);
}
