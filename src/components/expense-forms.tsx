"use client";

import { useActionState, useEffect, useRef } from "react";

import {
  saveExpenseAction,
  saveExpenseCategoryAction,
  saveRecurringExpenseAction,
} from "@/lib/actions/expenses";
import { idle } from "@/lib/actions/types";
import { toDateInput } from "@/lib/utils";
import { SubmitButton } from "./submit-button";
import { Alert, Checkbox, Field, Input, Select, Textarea } from "./ui";

type Option = { id: string; name: string };

const METHODS = [
  { value: "", label: "—" },
  { value: "CASH", label: "Efectivo" },
  { value: "TRANSFER", label: "Transferencia" },
  { value: "CARD", label: "Tarjeta / débito" },
  { value: "MERCADOPAGO", label: "Mercado Pago" },
  { value: "OTHER", label: "Otro" },
];

export type ExpenseValues = {
  id: string;
  description: string;
  categoryId: string;
  amount: string;
  date: string;
  dueDate: string | null;
  method: string | null;
  status: "PAID" | "PENDING";
  notes: string | null;
  receiptName: string | null;
};

function Feedback({ state }: { state: { error?: string; ok?: boolean; message?: string } }) {
  return (
    <>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.ok && state.message && <Alert tone="success">{state.message}</Alert>}
    </>
  );
}

/** Limpia el formulario de alta después de guardar bien. */
function useResetOnSuccess(state: { ok?: boolean }, enabled: boolean) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (enabled && state.ok) ref.current?.reset();
  }, [state, enabled]);
  return ref;
}

export function ExpenseForm({
  categories,
  expense,
  defaultDate,
}: {
  categories: Option[];
  expense?: ExpenseValues;
  /** Fecha sugerida para un gasto nuevo (hoy, o el día 1 si se mira otro mes). */
  defaultDate?: string;
}) {
  const [state, action] = useActionState(saveExpenseAction, idle);
  const formRef = useResetOnSuccess(state, !expense);

  return (
    <form ref={formRef} action={action} className="grid gap-4 p-5 sm:grid-cols-2">
      {expense && <input type="hidden" name="id" value={expense.id} />}

      <Field label="Descripción *" className="sm:col-span-2">
        <Input name="description" defaultValue={expense?.description} placeholder="Alquiler de diciembre" required />
      </Field>
      <Field label="Categoría *">
        <Select name="categoryId" required defaultValue={expense?.categoryId ?? ""}>
          <option value="" disabled>
            Elegí…
          </option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Importe *">
        <Input name="amount" inputMode="decimal" defaultValue={expense?.amount} placeholder="0" required />
      </Field>
      <Field label="Fecha *" hint="Mes al que corresponde el gasto.">
        <Input
          name="date"
          type="date"
          defaultValue={expense?.date ?? defaultDate ?? toDateInput(new Date())}
          required
        />
      </Field>
      <Field label="Vencimiento">
        <Input name="dueDate" type="date" defaultValue={expense?.dueDate ?? ""} />
      </Field>
      <Field label="Estado">
        <Select name="status" defaultValue={expense?.status ?? "PAID"}>
          <option value="PAID">Pagado</option>
          <option value="PENDING">Pendiente</option>
        </Select>
      </Field>
      <Field label="Medio de pago">
        <Select name="method" defaultValue={expense?.method ?? ""}>
          {METHODS.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field
        label="Comprobante"
        hint={expense?.receiptName ? `Adjunto: ${expense.receiptName}. Subí otro para reemplazarlo.` : "Foto o PDF, hasta 5 MB."}
        className="sm:col-span-2"
      >
        <input
          type="file"
          name="receipt"
          accept="image/jpeg,image/png,image/webp,image/heic,application/pdf"
          className="block text-xs text-ink-300 file:mr-3 file:rounded-lg file:border-0 file:bg-ink-800 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-ink-100 hover:file:bg-ink-700"
        />
        {expense?.receiptName && (
          <Checkbox name="removeReceipt" label="Quitar el comprobante" className="mt-2" />
        )}
      </Field>
      <Field label="Observaciones" className="sm:col-span-2">
        <Textarea name="notes" rows={2} defaultValue={expense?.notes ?? ""} />
      </Field>

      <div className="space-y-3 sm:col-span-2">
        <Feedback state={state} />
        <SubmitButton>{expense ? "Guardar cambios" : "Registrar gasto"}</SubmitButton>
      </div>
    </form>
  );
}

export type RecurringValues = {
  id: string;
  description: string;
  categoryId: string;
  amount: string;
  dayOfMonth: number;
  method: string | null;
  active: boolean;
};

export function RecurringExpenseForm({
  categories,
  recurring,
  currentPeriod,
}: {
  categories: Option[];
  recurring?: RecurringValues;
  currentPeriod: string;
}) {
  const [state, action] = useActionState(saveRecurringExpenseAction, idle);
  const formRef = useResetOnSuccess(state, !recurring);

  return (
    <form ref={formRef} action={action} className="grid gap-4 p-5 sm:grid-cols-2">
      {recurring && <input type="hidden" name="id" value={recurring.id} />}

      <Field label="Descripción *" className="sm:col-span-2">
        <Input name="description" defaultValue={recurring?.description} placeholder="Alquiler del local" required />
      </Field>
      <Field label="Categoría *">
        <Select name="categoryId" required defaultValue={recurring?.categoryId ?? ""}>
          <option value="" disabled>
            Elegí…
          </option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Importe mensual *">
        <Input name="amount" inputMode="decimal" defaultValue={recurring?.amount} required />
      </Field>
      <Field label="Vence el día">
        <Input name="dayOfMonth" type="number" min={1} max={31} defaultValue={recurring?.dayOfMonth ?? 10} />
      </Field>
      <Field label="Medio de pago habitual">
        <Select name="method" defaultValue={recurring?.method ?? ""}>
          {METHODS.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </Select>
      </Field>
      {recurring ? (
        <div className="flex items-end">
          <Checkbox name="active" label="Activo (se sigue generando)" defaultChecked={recurring.active} />
        </div>
      ) : (
        <Field label="Desde el mes" hint="Se genera desde este mes en adelante.">
          <Input name="startPeriod" type="month" defaultValue={currentPeriod} />
        </Field>
      )}

      <div className="space-y-3 sm:col-span-2">
        <Feedback state={state} />
        <SubmitButton variant={recurring ? "primary" : "secondary"}>
          {recurring ? "Guardar cambios" : "Crear gasto recurrente"}
        </SubmitButton>
      </div>
    </form>
  );
}

export function CategoryForm() {
  const [state, action] = useActionState(saveExpenseCategoryAction, idle);
  const formRef = useResetOnSuccess(state, true);

  return (
    <form ref={formRef} action={action} className="space-y-3 p-5">
      <div className="flex gap-2">
        <Input name="name" placeholder="Nueva categoría" required />
        <SubmitButton variant="secondary">Agregar</SubmitButton>
      </div>
      <Feedback state={state} />
    </form>
  );
}
