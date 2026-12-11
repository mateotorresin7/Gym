"use client";

import { useActionState, useState } from "react";

import { payTeacherAction, saveTeacherAction } from "@/lib/actions/teachers";
import { idle } from "@/lib/actions/types";
import { SubmitButton } from "./submit-button";
import { Alert, Checkbox, Field, Input, Select, Textarea } from "./ui";

type Scheme = "NONE" | "PER_CLASS" | "MONTHLY" | "PER_ATTENDANCE";

const SCHEMES: { value: Scheme; label: string; rateLabel: string }[] = [
  { value: "PER_CLASS", label: "Por clase dada", rateLabel: "Valor por clase" },
  { value: "MONTHLY", label: "Sueldo mensual fijo", rateLabel: "Monto mensual" },
  { value: "PER_ATTENDANCE", label: "Por alumno presente", rateLabel: "Valor por alumno presente" },
  { value: "NONE", label: "Sin liquidación (dueño, otro arreglo)", rateLabel: "" },
];

export type TeacherValues = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  dni: string | null;
  bio: string | null;
  bankAlias: string | null;
  teacherNotes: string | null;
  payScheme: Scheme;
  payRate: string | null;
  canLogin: boolean;
  disciplineIds: string[];
};

export function TeacherForm({
  teacher,
  disciplines,
}: {
  teacher?: TeacherValues;
  disciplines: { id: string; name: string }[];
}) {
  const [state, action] = useActionState(saveTeacherAction, idle);
  const [scheme, setScheme] = useState<Scheme>(teacher?.payScheme ?? "PER_CLASS");
  const [canLogin, setCanLogin] = useState(teacher?.canLogin ?? false);
  const rateLabel = SCHEMES.find((s) => s.value === scheme)?.rateLabel;

  return (
    <form action={action} className="grid gap-4 p-5 sm:grid-cols-2">
      {teacher && <input type="hidden" name="id" value={teacher.id} />}

      <Field label="Nombre y apellido *">
        <Input name="name" defaultValue={teacher?.name} required />
      </Field>
      <Field label="Email *">
        <Input name="email" type="email" defaultValue={teacher?.email} required />
      </Field>
      <Field label="Teléfono">
        <Input name="phone" defaultValue={teacher?.phone ?? ""} />
      </Field>
      <Field label="DNI">
        <Input name="dni" inputMode="numeric" defaultValue={teacher?.dni ?? ""} />
      </Field>

      <fieldset className="sm:col-span-2">
        <legend className="mb-2 text-xs font-semibold tracking-wide text-ink-400 uppercase">
          Disciplinas que enseña
        </legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {disciplines.map((d) => (
            <Checkbox
              key={d.id}
              name="disciplineIds"
              value={d.id}
              label={d.name}
              defaultChecked={teacher?.disciplineIds.includes(d.id)}
            />
          ))}
        </div>
      </fieldset>

      <Field label="Cómo se le paga">
        <Select name="payScheme" value={scheme} onChange={(e) => setScheme(e.target.value as Scheme)}>
          {SCHEMES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </Select>
      </Field>
      {scheme !== "NONE" ? (
        <Field label={`${rateLabel} *`}>
          <Input name="payRate" inputMode="decimal" placeholder="0" defaultValue={teacher?.payRate ?? ""} />
        </Field>
      ) : (
        <div />
      )}

      <Field label="CBU o alias" hint="Para transferirle la liquidación.">
        <Input name="bankAlias" defaultValue={teacher?.bankAlias ?? ""} />
      </Field>
      <Field label="Bio" hint="Se muestra en el sitio, en las clases.">
        <Input name="bio" defaultValue={teacher?.bio ?? ""} />
      </Field>

      <Field label="Notas internas" className="sm:col-span-2">
        <Textarea name="teacherNotes" rows={2} defaultValue={teacher?.teacherNotes ?? ""} />
      </Field>

      <div className="space-y-3 sm:col-span-2">
        <Checkbox
          name="canLogin"
          label="Puede entrar al panel (ve sus clases, sus alumnos y su liquidación)"
          checked={canLogin}
          onChange={(e) => setCanLogin(e.target.checked)}
        />
        {canLogin && (
          <Field
            label={teacher?.canLogin ? "Nueva contraseña" : "Contraseña *"}
            hint={teacher?.canLogin ? "Dejala vacía para no cambiarla." : "Mínimo 8 caracteres."}
          >
            <Input name="password" type="password" autoComplete="new-password" />
          </Field>
        )}
      </div>

      {state.error && (
        <div className="sm:col-span-2">
          <Alert tone="error">{state.error}</Alert>
        </div>
      )}
      {state.ok && state.message && (
        <div className="sm:col-span-2">
          <Alert tone="success">{state.message}</Alert>
        </div>
      )}
      <div className="sm:col-span-2">
        <SubmitButton pendingLabel="Guardando…">{teacher ? "Guardar cambios" : "Crear profesor"}</SubmitButton>
      </div>
    </form>
  );
}

export function PayoutForm({
  userId,
  period,
  computed,
  defaultAmount,
}: {
  userId: string;
  period: string;
  computed: string;
  defaultAmount: number;
}) {
  const [state, action] = useActionState(payTeacherAction, idle);
  return (
    <form action={action} className="space-y-4 p-5">
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="period" value={period} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Importe a pagar" hint={`Calculado: ${computed}. Podés ajustarlo.`}>
          <Input name="amount" inputMode="decimal" defaultValue={defaultAmount ? String(defaultAmount) : ""} required />
        </Field>
        <Field label="Medio de pago">
          <Select name="method" defaultValue="TRANSFER">
            <option value="TRANSFER">Transferencia</option>
            <option value="CASH">Efectivo</option>
            <option value="MERCADOPAGO">Mercado Pago</option>
            <option value="OTHER">Otro</option>
          </Select>
        </Field>
      </div>
      <Field label="Nota (opcional)">
        <Input name="notes" placeholder="Ajuste, adelanto, suplencias…" />
      </Field>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.ok && state.message && <Alert tone="success">{state.message}</Alert>}
      <SubmitButton className="w-full" pendingLabel="Registrando…">
        Registrar pago
      </SubmitButton>
    </form>
  );
}
