"use client";

import { useActionState } from "react";

import { createSessionAction, generateSessionsAction } from "@/lib/actions/classes";
import { idle } from "@/lib/actions/types";
import { toDateInput } from "@/lib/utils";
import { SubmitButton } from "./submit-button";
import { Alert, Field, Input, Select } from "./ui";

const WEEKDAYS = [
  { value: 1, label: "Lun" },
  { value: 2, label: "Mar" },
  { value: 3, label: "Mié" },
  { value: 4, label: "Jue" },
  { value: 5, label: "Vie" },
  { value: 6, label: "Sáb" },
  { value: 0, label: "Dom" },
];

type ClassOption = { id: string; name: string; capacity: number };

export function NewSessionForm({
  classes,
  date,
}: {
  classes: ClassOption[];
  date: string;
}) {
  const [state, action] = useActionState(createSessionAction, idle);

  return (
    <form action={action} className="grid gap-4 p-5 sm:grid-cols-4">
      <Field label="Clase" className="sm:col-span-2">
        <Select name="classId" required defaultValue={classes[0]?.id ?? ""}>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Fecha">
        <Input name="date" type="date" defaultValue={date} required />
      </Field>
      <Field label="Hora">
        <Input name="time" type="time" defaultValue="19:00" required />
      </Field>
      <Field label="Cupo" hint="Vacío = cupo de la clase.">
        <Input name="capacity" inputMode="numeric" placeholder="20" />
      </Field>

      <div className="flex items-end sm:col-span-4">
        <SubmitButton pendingLabel="Creando…">Crear turno</SubmitButton>
      </div>

      {state.error && (
        <div className="sm:col-span-4">
          <Alert tone="error">{state.error}</Alert>
        </div>
      )}
      {state.ok && state.message && (
        <div className="sm:col-span-4">
          <Alert tone="success">{state.message}</Alert>
        </div>
      )}
    </form>
  );
}

export function GenerateSessionsForm({ classes }: { classes: ClassOption[] }) {
  const [state, action] = useActionState(generateSessionsAction, idle);

  return (
    <form action={action} className="space-y-4 p-5">
      <div className="grid gap-4 sm:grid-cols-4">
        <Field label="Clase" className="sm:col-span-2">
          <Select name="classId" required defaultValue={classes[0]?.id ?? ""}>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Horario">
          <Input name="time" type="time" defaultValue="19:00" required />
        </Field>
        <Field label="Semanas" hint="Cuántas semanas repetir.">
          <Input name="weeks" type="number" min={1} max={26} defaultValue={4} />
        </Field>
        <Field label="Desde">
          <Input name="startDate" type="date" defaultValue={toDateInput(new Date())} />
        </Field>
        <Field label="Cupo" hint="Vacío = cupo de la clase.">
          <Input name="capacity" inputMode="numeric" placeholder="20" />
        </Field>
      </div>

      <div>
        <p className="label">Días de la semana</p>
        <div className="flex flex-wrap gap-2">
          {WEEKDAYS.map((d) => (
            <label
              key={d.value}
              className="flex cursor-pointer items-center gap-2 rounded-lg border border-ink-700 px-3 py-2 text-sm text-ink-200 hover:border-ink-500"
            >
              <input
                type="checkbox"
                name="weekdays"
                value={d.value}
                className="size-4 accent-brand-600"
              />
              {d.label}
            </label>
          ))}
        </div>
      </div>

      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.ok && state.message && <Alert tone="success">{state.message}</Alert>}

      <SubmitButton pendingLabel="Generando…">Generar turnos</SubmitButton>
    </form>
  );
}
