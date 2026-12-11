"use client";

import { useActionState } from "react";

import { saveClassAction } from "@/lib/actions/classes";
import { idle } from "@/lib/actions/types";
import { SubmitButton } from "./submit-button";
import { Alert, Checkbox, Field, Input, Select, Textarea } from "./ui";

export type ClassValues = {
  id?: string;
  name?: string;
  disciplineId?: string;
  description?: string | null;
  durationMin?: number;
  capacity?: number;
  room?: string | null;
  level?: string | null;
  imageUrl?: string | null;
  color?: string;
  trainerId?: string | null;
  active?: boolean;
};

export function ClassForm({
  gymClass,
  trainers,
  disciplines,
}: {
  gymClass?: ClassValues;
  trainers: { id: string; name: string }[];
  disciplines: { id: string; name: string }[];
}) {
  const [state, action] = useActionState(saveClassAction, idle);

  return (
    <form action={action} className="grid gap-4 p-5 sm:grid-cols-2">
      {gymClass?.id && <input type="hidden" name="id" value={gymClass.id} />}

      <Field label="Nombre *">
        <Input name="name" defaultValue={gymClass?.name} required />
      </Field>
      <Field label="Disciplina *">
        <Select name="disciplineId" defaultValue={gymClass?.disciplineId ?? ""} required>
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

      <Field label="Descripción" className="sm:col-span-2">
        <Textarea name="description" rows={2} defaultValue={gymClass?.description ?? ""} />
      </Field>

      <Field label="Duración (min)">
        <Input name="durationMin" type="number" min={15} max={180} defaultValue={gymClass?.durationMin ?? 60} />
      </Field>
      <Field label="Cupo">
        <Input name="capacity" type="number" min={1} max={200} defaultValue={gymClass?.capacity ?? 20} />
      </Field>

      <Field label="Sala">
        <Input name="room" defaultValue={gymClass?.room ?? ""} placeholder="Sala 2" />
      </Field>
      <Field label="Nivel">
        <Input name="level" defaultValue={gymClass?.level ?? ""} placeholder="Todos los niveles" />
      </Field>

      <Field label="Entrenador a cargo">
        <Select name="trainerId" defaultValue={gymClass?.trainerId ?? ""}>
          <option value="">Sin asignar</option>
          {trainers.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Color">
        <Input name="color" type="color" defaultValue={gymClass?.color ?? "#e11d48"} className="h-10 p-1" />
      </Field>

      <Field
        label="Imagen (URL)"
        className="sm:col-span-2"
        hint="Se muestra en la landing. Podés usar una foto propia o de Unsplash."
      >
        <Input name="imageUrl" defaultValue={gymClass?.imageUrl ?? ""} placeholder="https://…" />
      </Field>

      <div className="sm:col-span-2">
        <Checkbox name="active" label="Clase publicada" defaultChecked={gymClass?.active ?? true} />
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
        <SubmitButton>{gymClass?.id ? "Guardar cambios" : "Crear clase"}</SubmitButton>
      </div>
    </form>
  );
}
