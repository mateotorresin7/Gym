"use client";

import { useActionState, useState } from "react";

import { addChargeAction, registerPaymentAction, renewMembershipAction } from "@/lib/actions/members";
import { idle } from "@/lib/actions/types";
import { discountValue } from "@/lib/discounts";
import { formatMoney, toDateInput } from "@/lib/utils";
import type { PromotionRule } from "@/lib/promotions";
import { keepValues } from "./keep-values";
import { DiscountFields } from "./membership-edit-forms";
import { PlanFields, type PlanOption, type PlanSelection } from "./plan-fields";
import { PromotionPicker, type PromotionBaseContext } from "./promotion-picker";
import { SubmitButton } from "./submit-button";
import { Alert, Button, Checkbox, Field, Input, Select, Textarea } from "./ui";

const METHODS = [
  { value: "CASH", label: "Efectivo" },
  { value: "TRANSFER", label: "Transferencia" },
  { value: "CARD", label: "Tarjeta / débito" },
  { value: "MERCADOPAGO", label: "Mercado Pago" },
  { value: "OTHER", label: "Otro" },
];

export function RenewForm({
  memberId,
  plans,
  disciplines,
  members,
  promotions = [],
  promotionBase,
  canLoadPaid = false,
}: {
  memberId: string;
  plans: PlanOption[];
  disciplines: { id: string; name: string }[];
  members: { id: string; label: string }[];
  promotions?: PromotionRule[];
  promotionBase?: PromotionBaseContext;
  /** Muestra "ya venía paga" (dueño y recepción). */
  canLoadPaid?: boolean;
}) {
  const [state, action, pending] = useActionState(renewMembershipAction, idle);
  const [paidBefore, setPaidBefore] = useState(false);
  const [selection, setSelection] = useState<PlanSelection>({ planId: plans[0]?.id ?? "", groupSize: 1 });
  const [promotionId, setPromotionId] = useState("");

  // Si salió bien, el formulario arranca de cero; con un error conserva todo.
  const [formKey, setFormKey] = useState(0);
  const [lastState, setLastState] = useState(state);
  if (state !== lastState) {
    setLastState(state);
    if (state.ok) {
      setFormKey((k) => k + 1);
      setPaidBefore(false);
      setPromotionId("");
    }
  }

  return (
    <form key={formKey} onSubmit={keepValues(action)} className="space-y-4 p-5">
      <input type="hidden" name="memberId" value={memberId} />

      {canLoadPaid && (
        <Checkbox
          name="paidBefore"
          label="Cuota que ya venía paga (de antes de usar el sistema)"
          checked={paidBefore}
          onChange={(e) => {
            setPaidBefore(e.target.checked);
            setPromotionId("");
          }}
        />
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <PlanFields
          plans={plans}
          disciplines={disciplines}
          members={members}
          excludeMemberId={memberId}
          onChange={setSelection}
        />
        {promotionBase && !paidBefore && (
          <PromotionPicker
            rules={promotions}
            base={promotionBase}
            plans={plans}
            selection={selection}
            value={promotionId}
            onChange={setPromotionId}
          />
        )}
      </div>

      {paidBefore ? (
        <>
          <Field label="Vence el *" hint="Si te equivocás, cargala de nuevo: reemplaza a la anterior.">
            <Input name="endDate" type="date" required />
          </Field>
          <p className="text-xs text-ink-400">
            No suma a la caja, no queda como deuda y no le manda correo al alumno. Los avisos de
            vencimiento sí le van a llegar cuando corresponda.
          </p>
        </>
      ) : (
        <>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Inicio" hint="Si la cuota actual sigue vigente, arranca al vencer.">
            <Input name="startDate" type="date" defaultValue={toDateInput(new Date())} />
          </Field>
          <Field label="Precio de la cuota" hint="Vacío = precio de lista.">
            <Input name="amount" inputMode="decimal" placeholder="Precio del plan" />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Cobrado ahora" hint="Vacío = el total. Si paga menos, el resto queda como deuda.">
            <Input name="paidAmount" inputMode="decimal" placeholder="Total" />
          </Field>
          <Field label="Medio de pago">
            <Select name="method" defaultValue="CASH">
              {METHODS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <Field label="Notas">
          <Input name="notes" placeholder="Observaciones de la renovación." />
        </Field>

        {promotionId ? (
          <p className="text-xs text-ink-400">
            Con una promoción elegida no se carga descuento manual.
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <DiscountFields />
          </div>
        )}

        <Checkbox
          name="registerPayment"
          label="Registrar el pago (destildado: queda toda como deuda)"
          defaultChecked
        />
        </>
      )}

      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.ok && state.message && <Alert tone="success">{state.message}</Alert>}

      <SubmitButton className="w-full" disabled={pending}>
        {pending ? "Registrando…" : paidBefore ? "Cargar cuota ya paga" : "Registrar cuota"}
      </SubmitButton>
    </form>
  );
}

export type DebtOption = {
  ref: string;
  label: string;
  due: string;
  /** Precio original (sin descuento) y lo ya pagado, para calcular lo que queda. */
  listPrice: number;
  paid: number;
};

export function PaymentForm({
  memberId,
  debts = [],
  canDiscount = false,
}: {
  memberId: string;
  debts?: DebtOption[];
  /** Permite descontar la deuda al cobrarla (dueño y recepción). */
  canDiscount?: boolean;
}) {
  const [state, action, pending] = useActionState(registerPaymentAction, idle);
  const [debtRef, setDebtRef] = useState(debts[0]?.ref ?? "");
  const [discount, setDiscount] = useState({ percent: 0, amount: 0 });

  // Si salió bien, el formulario arranca de cero; con un error conserva todo.
  const [formKey, setFormKey] = useState(0);
  const [lastState, setLastState] = useState(state);
  if (state !== lastState) {
    setLastState(state);
    if (state.ok) {
      setFormKey((k) => k + 1);
      setDiscount({ percent: 0, amount: 0 });
    }
  }
  // La deuda elegida pudo saldarse con el pago anterior.
  const debt = debtRef ? (debts.find((d) => d.ref === debtRef) ?? debts[0]) : undefined;
  const off = debt ? discountValue(debt.listPrice, discount) : 0;
  const left = debt && off > 0 ? Math.max(debt.listPrice - off - debt.paid, 0) : null;

  return (
    <form key={formKey} onSubmit={keepValues(action)} className="space-y-4 p-5">
      <input type="hidden" name="memberId" value={memberId} />

      {debts.length > 0 && (
        <Field label="Aplicar a" hint="Elegí la cuota o el cargo que paga, o «Pago suelto» para otro concepto.">
          <Select
            name="debtRef"
            value={debt?.ref ?? ""}
            onChange={(e) => {
              setDebtRef(e.target.value);
              if (!e.target.value) setDiscount({ percent: 0, amount: 0 });
            }}
          >
            {debts.map((d) => (
              <option key={d.ref} value={d.ref}>
                {d.label} — debe {d.due}
              </option>
            ))}
            <option value="">Pago suelto (no salda ninguna deuda)</option>
          </Select>
        </Field>
      )}

      {canDiscount && debt && (
        <div className="grid gap-4 sm:grid-cols-2">
          <DiscountFields onChange={setDiscount} />
        </div>
      )}
      {left !== null && (
        <p className="rounded-lg bg-emerald-950 px-3 py-2 text-sm text-emerald-300">
          Descuento de {formatMoney(off)} →{" "}
          {left > 0 ? <b>queda por pagar {formatMoney(left)}</b> : <b>no queda nada por pagar</b>}
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Importe" hint={left !== null ? "Vacío = todo lo que queda." : undefined}>
          <Input
            name="amount"
            inputMode="decimal"
            placeholder={left !== null ? String(left) : "0"}
            required={left === null}
          />
        </Field>
        <Field label="Fecha">
          <Input name="paidAt" type="date" defaultValue={toDateInput(new Date())} />
        </Field>
      </div>

      <Field label="Concepto">
        <Input name="concept" placeholder="Clase suelta, indumentaria, matrícula…" />
      </Field>

      <Field label="Medio de pago">
        <Select name="method" defaultValue="CASH">
          {METHODS.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </Select>
      </Field>

      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.ok && state.message && <Alert tone="success">{state.message}</Alert>}

      <Button type="submit" variant="secondary" className="w-full" disabled={pending}>
        {pending ? "Registrando…" : left === 0 ? "Aplicar descuento" : "Registrar pago"}
      </Button>
    </form>
  );
}

/** Cargo pendiente: suma a la deuda hasta que se paga. */
export function ChargeForm({ memberId }: { memberId: string }) {
  const [state, action] = useActionState(addChargeAction, idle);
  const [key, setKey] = useState(0);
  const [lastOk, setLastOk] = useState(state);
  if (state !== lastOk) {
    setLastOk(state);
    if (state.ok) setKey((k) => k + 1);
  }

  return (
    <form key={key} action={action} className="space-y-4 p-5">
      <input type="hidden" name="memberId" value={memberId} />
      <Field label="Concepto">
        <Input name="concept" placeholder="Matrícula, indumentaria, examen…" required />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Importe">
          <Input name="amount" inputMode="decimal" placeholder="0" required />
        </Field>
        <Field label="Fecha">
          <Input name="date" type="date" defaultValue={toDateInput(new Date())} />
        </Field>
      </div>
      <Field label="Nota (opcional)">
        <Input name="notes" />
      </Field>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.ok && state.message && <Alert tone="success">{state.message}</Alert>}
      <SubmitButton variant="secondary" className="w-full" pendingLabel="Guardando…">
        Agregar cargo
      </SubmitButton>
    </form>
  );
}

export function NotesBox({ label, value }: { label: string; value: string }) {
  return (
    <Field label={label}>
      <Textarea readOnly rows={3} value={value} className="resize-none" />
    </Field>
  );
}
