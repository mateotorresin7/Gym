"use server";

import { revalidatePath } from "next/cache";
import type { ExpenseStatus, PaymentMethod } from "@prisma/client";

import { MANAGER_ROLES, requireUser } from "../auth";
import { generateRecurringExpenses } from "../expenses";
import { getGym } from "../gym";
import { prisma } from "../prisma";
import { periodOf } from "../utils";
import { bool, date, done, fail, num, optStr, str, type ActionState } from "./types";

const METHODS: PaymentMethod[] = ["CASH", "TRANSFER", "CARD", "MERCADOPAGO", "OTHER"];
const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;
// Lista cerrada: un SVG o un HTML servido desde el mismo dominio podría
// ejecutar código en el panel.
const RECEIPT_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf"];

function method(form: FormData): PaymentMethod | null {
  const value = str(form, "method");
  return METHODS.includes(value as PaymentMethod) ? (value as PaymentMethod) : null;
}

async function checkCategory(gymId: string, categoryId: string) {
  if (!categoryId) return "Elegí una categoría.";
  const ok = await prisma.expenseCategory.count({ where: { id: categoryId, gymId } });
  return ok ? null : "La categoría no existe.";
}

function revalidate() {
  revalidatePath("/admin/gastos");
  revalidatePath("/admin");
}

// ------------------------------------------------------------------ Gastos

export async function saveExpenseAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const user = await requireUser(MANAGER_ROLES);
  const gym = await getGym();

  const id = str(form, "id");
  const description = str(form, "description");
  const categoryId = str(form, "categoryId");
  const amount = num(form, "amount");
  const when = date(form, "date");
  const status: ExpenseStatus = str(form, "status") === "PAID" ? "PAID" : "PENDING";

  if (!description) return fail("La descripción es obligatoria.");
  if (amount <= 0) return fail("El importe debe ser mayor a cero.");
  if (!when) return fail("La fecha es obligatoria.");
  const categoryError = await checkCategory(gym.id, categoryId);
  if (categoryError) return fail(categoryError);

  const file = form.get("receipt");
  const hasFile = file instanceof File && file.size > 0;
  if (hasFile) {
    if (file.size > MAX_RECEIPT_BYTES) return fail("El comprobante supera los 5 MB.");
    if (!RECEIPT_TYPES.includes(file.type))
      return fail("El comprobante tiene que ser una foto (JPG, PNG, WEBP, HEIC) o un PDF.");
  }

  const data = {
    description,
    categoryId,
    amount,
    date: when,
    dueDate: date(form, "dueDate"),
    method: method(form),
    status,
    notes: optStr(form, "notes"),
  };

  let expenseId = id;
  if (id) {
    const existing = await prisma.expense.findFirst({ where: { id, gymId: gym.id } });
    if (!existing) return fail("El gasto no existe.");
    await prisma.expense.update({
      where: { id },
      data: {
        ...data,
        paidAt: status === "PAID" ? (existing.paidAt ?? new Date()) : null,
      },
    });
  } else {
    const created = await prisma.expense.create({
      data: {
        ...data,
        gymId: gym.id,
        paidAt: status === "PAID" ? new Date() : null,
        createdById: user.id,
      },
    });
    expenseId = created.id;
  }

  if (bool(form, "removeReceipt")) {
    await prisma.expenseReceipt.deleteMany({ where: { expenseId } });
  }
  if (hasFile) {
    const bytes = Buffer.from(await file.arrayBuffer());
    await prisma.expenseReceipt.upsert({
      where: { expenseId },
      create: { expenseId, filename: file.name || "comprobante", mime: file.type, data: bytes },
      update: { filename: file.name || "comprobante", mime: file.type, data: bytes },
    });
  }

  revalidate();
  return done(id ? "Gasto actualizado." : "Gasto registrado.");
}

/** Marca un gasto pendiente como pagado (hoy) o lo vuelve a pendiente. */
export async function toggleExpensePaidAction(form: FormData) {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const expense = await prisma.expense.findFirst({ where: { id: str(form, "id"), gymId: gym.id } });
  if (!expense) return;
  const paid = expense.status !== "PAID";
  await prisma.expense.update({
    where: { id: expense.id },
    data: {
      status: paid ? "PAID" : "PENDING",
      paidAt: paid ? new Date() : null,
      method: paid ? (method(form) ?? expense.method) : expense.method,
    },
  });
  revalidate();
}

export async function deleteExpenseAction(form: FormData) {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  await prisma.expense.deleteMany({ where: { id: str(form, "id"), gymId: gym.id } });
  revalidate();
}

// -------------------------------------------------------------- Recurrentes

export async function saveRecurringExpenseAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();

  const id = str(form, "id");
  const description = str(form, "description");
  const categoryId = str(form, "categoryId");
  const amount = num(form, "amount");
  const dayOfMonth = Math.round(num(form, "dayOfMonth", 10));

  if (!description) return fail("La descripción es obligatoria.");
  if (amount <= 0) return fail("El importe debe ser mayor a cero.");
  if (dayOfMonth < 1 || dayOfMonth > 31) return fail("El día de vencimiento va de 1 a 31.");
  const categoryError = await checkCategory(gym.id, categoryId);
  if (categoryError) return fail(categoryError);

  const data = {
    description,
    categoryId,
    amount,
    dayOfMonth,
    method: method(form),
    active: id ? bool(form, "active") : true,
  };

  if (id) {
    const exists = await prisma.recurringExpense.count({ where: { id, gymId: gym.id } });
    if (!exists) return fail("El gasto recurrente no existe.");
    // Cambiar el importe afecta a los meses que se generen de acá en adelante;
    // los ya generados se corrigen uno por uno.
    await prisma.recurringExpense.update({ where: { id }, data });
  } else {
    const start = str(form, "startPeriod") || periodOf(new Date());
    if (!/^\d{4}-\d{2}$/.test(start)) return fail("Mes de inicio inválido.");
    await prisma.recurringExpense.create({
      data: { ...data, gymId: gym.id, startPeriod: start },
    });
  }

  await generateRecurringExpenses(gym.id);
  revalidate();
  return done(
    id
      ? "Gasto recurrente actualizado. Los meses ya generados no cambian."
      : "Gasto recurrente creado. Se va a generar como pendiente todos los meses.",
  );
}

/**
 * Elimina un gasto recurrente. Los gastos que ya generó quedan como gastos
 * comunes (con su estado y comprobante): borrarlos es aparte.
 */
export async function deleteRecurringExpenseAction(form: FormData) {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  await prisma.recurringExpense.deleteMany({ where: { id: str(form, "id"), gymId: gym.id } });
  revalidate();
}

// -------------------------------------------------------------- Categorías

export async function saveExpenseCategoryAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const name = str(form, "name");
  if (!name) return fail("Escribí el nombre de la categoría.");
  const count = await prisma.expenseCategory.count({ where: { gymId: gym.id } });
  try {
    await prisma.expenseCategory.create({ data: { gymId: gym.id, name, sortOrder: count } });
  } catch {
    return fail("Ya existe una categoría con ese nombre.");
  }
  revalidate();
  return done("Categoría agregada.");
}

export async function renameExpenseCategoryAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const name = str(form, "name");
  if (!name) return fail("El nombre no puede quedar vacío.");
  const category = await prisma.expenseCategory.findFirst({ where: { id: str(form, "id"), gymId: gym.id } });
  if (!category) return fail("La categoría no existe.");
  try {
    await prisma.expenseCategory.update({ where: { id: category.id }, data: { name } });
  } catch {
    return fail("Ya existe una categoría con ese nombre.");
  }
  revalidate();
  return done("Guardada.");
}

/** Oculta o vuelve a mostrar una categoría al cargar gastos (los ya cargados no cambian). */
export async function toggleExpenseCategoryAction(form: FormData) {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const category = await prisma.expenseCategory.findFirst({ where: { id: str(form, "id"), gymId: gym.id } });
  if (!category) return;
  await prisma.expenseCategory.update({ where: { id: category.id }, data: { active: !category.active } });
  revalidate();
}

/** Sólo se borra si ningún gasto ni gasto recurrente la usa; si no, se oculta. */
export async function deleteExpenseCategoryAction(form: FormData) {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const category = await prisma.expenseCategory.findFirst({
    where: { id: str(form, "id"), gymId: gym.id },
    include: { _count: { select: { expenses: true, recurring: true } } },
  });
  if (!category || category._count.expenses + category._count.recurring > 0) return;
  await prisma.expenseCategory.delete({ where: { id: category.id } });
  revalidate();
}
