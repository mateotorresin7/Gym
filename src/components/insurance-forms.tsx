"use client";

import { useActionState, useState } from "react";

import { addInsuranceAction, bulkInsuranceAction, updateInsuranceAction } from "@/lib/actions/insurance";
import { idle } from "@/lib/actions/types";
import { insuranceEnd } from "@/lib/insurance";
import { keepValues } from "./keep-values";
import { Alert, Button, Field, Input, Select } from "./ui";

const show = (ymd: string) => ymd.split("-").reverse().join("/");
const endHint = (start: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(start) ? `Vence el ${show(insuranceEnd(start))}.` : undefined;

function Feedback({ state }: { state: { error?: string; ok?: boolean; message?: string } }) {
  return (
    <>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.ok && state.message && <Alert tone="success">{state.message}</Alert>}
    </>
  );
}

export function InsuranceForm({
  memberId,
  renewing,
  chargeStart,
  joinedAt,
  today,
}: {
  memberId: string;
  /** Ya tuvo un seguro: por defecto se cobra la renovación. */
  renewing: boolean;
  /** Inicio si se cobra ahora: hoy, o cuando vence el actual. */
  chargeStart: string;
  joinedAt: string;
  today: string;
}) {
  const [state, action, pending] = useActionState(addInsuranceAction, idle);
  const [chosenMode, setMode] = useState<string | null>(null);
  const [chosenStart, setStart] = useState<string | null>(null);

  // Si salió bien, el formulario arranca de cero; con un error conserva todo.
  const [formKey, setFormKey] = useState(0);
  const [lastState, setLastState] = useState(state);
  if (state !== lastState) {
    setLastState(state);
    if (state.ok) {
      setFormKey((k) => k + 1);
      setMode(null);
      setStart(null);
    }
  }

  const mode = chosenMode ?? (renewing ? "CHARGE" : "PAID");
  const charge = mode === "CHARGE";
  const start = chosenStart ?? (charge || renewing ? chargeStart : joinedAt);

  return (
    <form key={formKey} onSubmit={keepValues(action)} className="space-y-4 p-5">
      <input type="hidden" name="memberId" value={memberId} />
      <Field label="¿Cómo lo pagó?">
        <Select
          name="mode"
          value={mode}
          onChange={(e) => {
            setMode(e.target.value);
            setStart(null);
          }}
        >
          <option value="CHARGE">Lo paga ahora (suma a la caja)</option>
          <option value="PAID">Ya lo tenía pago (no suma a la caja)</option>
        </Select>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Inicio del seguro" hint={endHint(start)}>
          <Input type="date" name="startDate" value={start} onChange={(e) => setStart(e.target.value)} required />
        </Field>
        <Field label="Fecha de pago" hint={charge ? undefined : "Vacío = la de inicio."}>
          <Input key={mode} type="date" name="paidAt" defaultValue={charge ? today : ""} max={today} />
        </Field>
        {charge && (
          <>
            <Field label="Importe">
              <Input name="amount" inputMode="decimal" placeholder="0" required />
            </Field>
            <Field label="Medio de pago">
              <Select name="method">
                <option value="CASH">Efectivo</option>
                <option value="TRANSFER">Transferencia</option>
                <option value="CARD">Tarjeta</option>
                <option value="MERCADOPAGO">Mercado Pago</option>
                <option value="OTHER">Otro</option>
              </Select>
            </Field>
          </>
        )}
      </div>
      <Feedback state={state} />
      <Button type="submit" variant="secondary" className="w-full" disabled={pending}>
        {pending ? "Guardando…" : renewing ? "Renovar seguro" : "Registrar seguro"}
      </Button>
    </form>
  );
}

export function EditInsuranceForm({ id, startDate, paidAt }: { id: string; startDate: string; paidAt: string }) {
  const [state, action, pending] = useActionState(updateInsuranceAction, idle);
  const [start, setStart] = useState(startDate);
  return (
    <form onSubmit={keepValues(action)} className="space-y-3 pt-3">
      <input type="hidden" name="id" value={id} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Inicio" hint={endHint(start)}>
          <Input type="date" name="startDate" value={start} onChange={(e) => setStart(e.target.value)} required />
        </Field>
        <Field label="Fecha de pago">
          <Input type="date" name="paidAt" defaultValue={paidAt} required />
        </Field>
      </div>
      <Feedback state={state} />
      <Button type="submit" variant="secondary" size="sm" disabled={pending}>
        {pending ? "Guardando…" : "Guardar fechas"}
      </Button>
    </form>
  );
}

export type BulkMember = { id: string; name: string; joined: string; until: string; hint: boolean };

/** Carga inicial: marcar a quienes ya tienen el seguro pago desde que entraron. */
export function BulkInsuranceForm({ members }: { members: BulkMember[] }) {
  const [state, action, pending] = useActionState(bulkInsuranceAction, idle);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const selected = members.filter((m) => picked.has(m.id));
  const hinted = members.filter((m) => m.hint);
  const toggle = (id: string) =>
    setPicked((p) => {
      const next = new Set(p);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const pick = (list: BulkMember[]) => setPicked(new Set(list.map((m) => m.id)));

  return (
    <form onSubmit={keepValues(action)}>
      {selected.map((m) => (
        <input key={m.id} type="hidden" name="memberIds" value={m.id} />
      ))}
      <div className="space-y-3 border-b border-ink-800 p-5">
        <div className="flex flex-wrap items-center gap-2">
          {hinted.length > 0 && (
            <Button type="button" variant="secondary" size="sm" onClick={() => pick(hinted)}>
              Marcar los {hinted.length} que tenían ECCO en Finegym
            </Button>
          )}
          <Button type="button" variant="secondary" size="sm" onClick={() => pick(members)}>
            Marcar todos
          </Button>
          <Button type="button" variant="secondary" size="sm" onClick={() => pick([])}>
            Desmarcar
          </Button>
          <Button type="submit" size="sm" disabled={pending || !selected.length} className="sm:ml-auto">
            {pending ? "Guardando…" : `Registrar seguro a ${selected.length}`}
          </Button>
        </div>
        <Feedback state={state} />
      </div>
      <ul className="divide-y divide-ink-850 text-sm">
        {members.map((m) => (
          <li key={m.id} className="flex items-center gap-3 px-5 py-2.5">
            <input
              type="checkbox"
              id={`seg-${m.id}`}
              checked={picked.has(m.id)}
              onChange={() => toggle(m.id)}
              className="size-4 shrink-0 accent-brand-600"
            />
            <label htmlFor={`seg-${m.id}`} className="min-w-0 flex-1 cursor-pointer">
              <span className="font-medium text-white">{m.name}</span>
              {m.hint && <span className="ml-2 text-xs text-sky-300">tenía ECCO en Finegym</span>}
              <span className="block text-xs text-ink-500">
                Alta {m.joined} → vencería el {m.until}
              </span>
            </label>
            <a
              href={`/admin/socios/${m.id}#seguro`}
              className="shrink-0 text-xs font-semibold text-brand-400 hover:underline"
            >
              Ver ficha
            </a>
          </li>
        ))}
      </ul>
    </form>
  );
}
