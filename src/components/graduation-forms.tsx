"use client";

import { useActionState, useState } from "react";

import { registerGraduationAction, saveRankAction } from "@/lib/actions/graduations";
import { idle } from "@/lib/actions/types";
import { dniText, toDateInput } from "@/lib/utils";
import { SubmitButton } from "./submit-button";
import { Alert, Checkbox, Field, Input, Select, Textarea } from "./ui";

// ----------------------------------------------------------------- Grados

export type RankValues = {
  id?: string;
  disciplineId?: string;
  name?: string;
  sortOrder?: number;
  active?: boolean;
};

export function RankForm({
  rank,
  disciplines,
}: {
  rank?: RankValues;
  disciplines: { id: string; name: string }[];
}) {
  const [state, action] = useActionState(saveRankAction, idle);

  return (
    <form action={action} className="grid gap-3 p-4 sm:grid-cols-2">
      {rank?.id && <input type="hidden" name="id" value={rank.id} />}

      <Field label="Disciplina *">
        <Select name="disciplineId" defaultValue={rank?.disciplineId ?? ""} required>
          <option value="" disabled>
            Elegí una disciplina
          </option>
          {disciplines.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Nombre del grado *" hint="Ej: Azul, Nivel 2, Prajioud Verde.">
        <Input name="name" defaultValue={rank?.name} required />
      </Field>
      <Field label="Orden de progresión">
        <Input name="sortOrder" type="number" defaultValue={rank?.sortOrder ?? 0} />
      </Field>
      <div className="flex items-end">
        <Checkbox name="active" label="Activo" defaultChecked={rank?.active ?? true} />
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
        <SubmitButton size="sm">{rank?.id ? "Guardar cambios" : "Agregar grado"}</SubmitButton>
      </div>
    </form>
  );
}

// ------------------------------------------------------------- Graduar

type DisciplineWithRanks = {
  id: string;
  name: string;
  ranks: { id: string; name: string; active: boolean }[];
};

export function GraduationForm({
  disciplines,
  members,
  defaultMemberId,
}: {
  disciplines: DisciplineWithRanks[];
  members: { id: string; firstName: string; lastName: string; dni: string | null }[];
  defaultMemberId?: string;
}) {
  const [state, action] = useActionState(registerGraduationAction, idle);
  const [disciplineId, setDisciplineId] = useState(disciplines[0]?.id ?? "");
  const ranks = disciplines.find((d) => d.id === disciplineId)?.ranks.filter((r) => r.active) ?? [];

  return (
    <form action={action} className="grid gap-4 p-5 sm:grid-cols-2">
      <Field label="Alumno *" className="sm:col-span-2">
        <Select name="memberId" required defaultValue={defaultMemberId ?? ""}>
          <option value="" disabled>
            Elegí un alumno
          </option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.lastName}, {m.firstName} — {dniText(m.dni)}
            </option>
          ))}
        </Select>
      </Field>

      <Field label="Disciplina *">
        <Select
          name="disciplineId"
          required
          value={disciplineId}
          onChange={(e) => setDisciplineId(e.target.value)}
        >
          {disciplines.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Grado otorgado *" hint={ranks.length === 0 ? "Esta disciplina no tiene grados configurados." : undefined}>
        <Select name="rankId" required defaultValue="">
          <option value="" disabled>
            Elegí un grado
          </option>
          {ranks.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </Select>
      </Field>

      <Field label="Grados / franjas" hint="Si corresponde (ej: franjas dentro del cinturón).">
        <Input name="stripes" type="number" min={0} max={10} placeholder="0" />
      </Field>
      <Field label="Fecha">
        <Input name="grantedAt" type="date" defaultValue={toDateInput(new Date())} />
      </Field>

      <Field label="Observaciones del profesor" className="sm:col-span-2">
        <Textarea name="notes" rows={2} placeholder="Criterio, evaluación, lo que corresponda." />
      </Field>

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
        <SubmitButton>Registrar graduación</SubmitButton>
      </div>
    </form>
  );
}
