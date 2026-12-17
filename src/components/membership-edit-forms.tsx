"use client";

import { useActionState, useState } from "react";

import { cancelDebtAction, changePlanAction, discountMembershipAction } from "@/lib/actions/members";
import { idle } from "@/lib/actions/types";
import { FRIEND_DISCOUNT } from "@/lib/discounts";
import { keepValues } from "./keep-values";
import type { DebtOption } from "./membership-forms";
import { PlanFields, type PlanOption } from "./plan-fields";
import { Alert, Button, Checkbox, Field, Input, Select } from "./ui";

/** Cuota que se puede modificar desde la ficha. */
export type EditableQuota = {
  id: string;
  label: string;
  planId: string;
  disciplineId: string | null;
  canChangePlan: boolean;
};

function Feedback({ state }: { state: { error?: string; ok?: boolean; message?: string } }) {
  return (
    <>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.ok && state.message && <Alert tone="success">{state.message}</Alert>}
    </>
  );
}

/** Lee "10.000" o "12,5" mientras se escribe (el servidor lo vuelve a leer). */
const parseAmount = (raw: string) =>
  Number(raw.replace(/[$\s]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")) || 0;

/** Tipo de descuento: los de traer amigos ya vienen con su porcentaje. */
export function DiscountFields({
  emptyLabel = "Sin descuento",
  onChange,
}: {
  emptyLabel?: string;
  /** Avisa el descuento elegido, para mostrar cuánto queda. */
  onChange?: (discount: { percent: number; amount: number }) => void;
}) {
  const [kind, setKind] = useState("");
  const notify = (k: string, raw: string) =>
    onChange?.({
      percent: FRIEND_DISCOUNT[k]?.percent ?? (k === "PERCENT" ? parseAmount(raw) : 0),
      amount: k === "AMOUNT" ? parseAmount(raw) : 0,
    });
  const friends = kind === "FRIEND_1" || kind === "FRIEND_2";
  return (
    <>
      <Field label="Descuento">
        <Select name="discountKind" value={kind} onChange={(e) => {
            setKind(e.target.value);
            notify(e.target.value, "");
          }}
        >
          <option value="">{emptyLabel}</option>
          <option value="FRIEND_1">Trajo 1 amigo — 50 %</option>
          <option value="FRIEND_2">Trajo 2 amigos — cuota gratis</option>
          <option value="PERCENT">Otro porcentaje</option>
          <option value="AMOUNT">Importe fijo</option>
        </Select>
      </Field>
      {(kind === "PERCENT" || kind === "AMOUNT") && (
        <Field label={kind === "PERCENT" ? "Porcentaje *" : "Importe a descontar *"}>
          <Input
            key={kind}
            name="discountValue"
            inputMode="decimal"
            placeholder={kind === "PERCENT" ? "20" : "10.000"}
            onChange={(e) => notify(kind, e.target.value)}
            required
          />
        </Field>
      )}
      {kind && (
        <Field label={friends ? "¿A quién trajo?" : "Motivo del descuento"} className={friends ? "" : "sm:col-span-2"}>
          <Input name="discountReason" placeholder={friends ? "Nombre y apellido" : "Beca, acuerdo especial…"} />
        </Field>
      )}
    </>
  );
}

function QuotaSelect({ quotas, value, onChange }: { quotas: EditableQuota[]; value: string; onChange: (id: string) => void }) {
  return (
    <Field label="Cuota" className="sm:col-span-2">
      <Select name="membershipId" value={value} onChange={(e) => onChange(e.target.value)}>
        {quotas.map((q) => (
          <option key={q.id} value={q.id}>
            {q.label}
          </option>
        ))}
      </Select>
    </Field>
  );
}

export function ChangePlanForm({
  memberId,
  quotas,
  plans,
  disciplines,
}: {
  memberId: string;
  quotas: EditableQuota[];
  plans: PlanOption[];
  disciplines: { id: string; name: string }[];
}) {
  const [state, action, pending] = useActionState(changePlanAction, idle);
  const [quotaId, setQuotaId] = useState(quotas[0]?.id ?? "");
  const quota = quotas.find((q) => q.id === quotaId) ?? quotas[0];
  if (!quota) return null;
  return (
    <form onSubmit={keepValues(action)} className="space-y-4 p-5">
      <input type="hidden" name="memberId" value={memberId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <QuotaSelect quotas={quotas} value={quota.id} onChange={setQuotaId} />
        <PlanFields
          key={quota.id}
          plans={plans.filter((p) => p.maxMembers === 1)}
          disciplines={disciplines}
          initialPlanId={quota.planId}
          initialDisciplineId={quota.disciplineId}
        />
        <Field
          label="Precio de esta cuota"
          hint="El vencimiento no cambia. La próxima cuota se cobra al precio del plan que elijas al renovar."
          className="sm:col-span-2"
        >
          <Select name="priceMode" defaultValue="keep">
            <option value="keep">Mantener el precio: no se cobra ni se devuelve nada</option>
            <option value="plan">Usar el precio del plan nuevo: la diferencia queda como deuda</option>
          </Select>
        </Field>
      </div>
      <Feedback state={state} />
      <Button type="submit" variant="secondary" className="w-full" disabled={pending}>
        {pending ? "Cambiando…" : "Cambiar plan"}
      </Button>
    </form>
  );
}

export function DiscountForm({ memberId, items }: { memberId: string; items: { ref: string; label: string }[] }) {
  const [state, action, pending] = useActionState(discountMembershipAction, idle);
  if (!items.length)
    return (
      <div className="space-y-4 p-5">
        <Feedback state={state} />
        <p className="text-sm text-ink-400">
          No tiene deudas para descontar. Para descontarle la próxima, usá «Renovar cuota»: arranca
          cuando vence la actual.
        </p>
      </div>
    );
  return (
    <form onSubmit={keepValues(action)} className="space-y-4 p-5">
      <input type="hidden" name="memberId" value={memberId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Aplicar a" className="sm:col-span-2">
          <Select name="debtRef">
            {items.map((i) => (
              <option key={i.ref} value={i.ref}>
                {i.label}
              </option>
            ))}
          </Select>
        </Field>
        <DiscountFields emptyLabel="Sin descuento (quita el que tenga)" />
      </div>
      <Feedback state={state} />
      <Button type="submit" variant="secondary" className="w-full" disabled={pending}>
        {pending ? "Guardando…" : "Guardar descuento"}
      </Button>
    </form>
  );
}

/** Deja de reclamar una deuda sin registrarla como pagada. */
export function CancelDebtForm({ memberId, debts }: { memberId: string; debts: DebtOption[] }) {
  const [state, action, pending] = useActionState(cancelDebtAction, idle);
  return (
    <form onSubmit={keepValues(action)} className="space-y-4 p-5">
      <input type="hidden" name="memberId" value={memberId} />
      {debts.length > 0 && (
        <>
          <Field label="Deuda">
            <Select name="debtRef">
              {debts.map((d) => (
                <option key={d.ref} value={d.ref}>
                  {d.label} — debe {d.due}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Motivo *" hint="Queda anotado con la fecha y quién la canceló.">
            <Input name="reason" placeholder="Cargada por error, acuerdo con el dueño…" maxLength={200} required />
          </Field>
          <Checkbox name="confirm" label="Confirmo que no se va a cobrar" />
        </>
      )}
      <Feedback state={state} />
      {debts.length > 0 && (
        <Button type="submit" variant="danger" className="w-full" disabled={pending}>
          {pending ? "Cancelando…" : "Cancelar deuda"}
        </Button>
      )}
    </form>
  );
}
