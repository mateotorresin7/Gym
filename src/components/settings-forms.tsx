"use client";

import { useActionState, useEffect, useRef, useState } from "react";

import { saveDisciplineAction } from "@/lib/actions/disciplines";
import {
  saveGymAction,
  savePlanAction,
  saveUserAction,
} from "@/lib/actions/settings";
import { idle } from "@/lib/actions/types";
import { SubmitButton } from "./submit-button";
import { Alert, Checkbox, Field, Input, Select, Textarea } from "./ui";

// ------------------------------------------------------------- Disciplinas

export type DisciplineValues = {
  id?: string;
  name?: string;
  color?: string;
  active?: boolean;
  sortOrder?: number;
};

export function DisciplineForm({ discipline }: { discipline?: DisciplineValues }) {
  const [state, action] = useActionState(saveDisciplineAction, idle);

  return (
    <form action={action} className="grid gap-4 p-5 sm:grid-cols-2">
      {discipline?.id && <input type="hidden" name="id" value={discipline.id} />}

      <Field label="Nombre *">
        <Input name="name" defaultValue={discipline?.name} placeholder="Boxeo" required />
      </Field>
      <Field label="Color">
        <Input
          name="color"
          type="color"
          defaultValue={discipline?.color ?? "#e11d48"}
          className="h-10 p-1"
        />
      </Field>

      <Field label="Orden">
        <Input name="sortOrder" type="number" defaultValue={discipline?.sortOrder ?? 0} />
      </Field>
      <div className="flex items-end">
        <Checkbox name="active" label="Activa" defaultChecked={discipline?.active ?? true} />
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
        <SubmitButton>{discipline?.id ? "Guardar cambios" : "Crear disciplina"}</SubmitButton>
      </div>
    </form>
  );
}

// ------------------------------------------------------------------ Planes

export type PlanValues = {
  id?: string;
  name?: string;
  description?: string | null;
  kind?: "FREE_PASS" | "SINGLE_DISCIPLINE" | "MULTI_DISCIPLINE";
  price?: string;
  durationDays?: number;
  durationMonths?: number | null;
  weeklyQuota?: number | null;
  disciplineCount?: number | null;
  maxMembers?: number;
  availableFrom?: string | null;
  availableUntil?: string | null;
  conditions?: string | null;
  disciplineIds?: string[];
  featured?: boolean;
  active?: boolean;
  sortOrder?: number;
};

function durationPreset(plan?: PlanValues): string {
  if (!plan?.id) return "1";
  if (!plan.durationMonths) return "days";
  return [1, 6, 12].includes(plan.durationMonths) ? String(plan.durationMonths) : "months";
}

export function PlanForm({
  plan,
  disciplines,
}: {
  plan?: PlanValues;
  disciplines: { id: string; name: string }[];
}) {
  const [state, action] = useActionState(savePlanAction, idle);
  const [kind, setKind] = useState(plan?.kind ?? "SINGLE_DISCIPLINE");
  const [duration, setDuration] = useState(durationPreset(plan));
  const formRef = useRef<HTMLFormElement>(null);

  // Al crear un plan, el formulario vuelve a quedar vacío para el siguiente.
  useEffect(() => {
    if (plan?.id || !state.ok) return;
    formRef.current?.reset();
    setKind("SINGLE_DISCIPLINE");
    setDuration("1");
  }, [state, plan?.id]);

  return (
    <form ref={formRef} action={action} className="grid gap-4 p-5 sm:grid-cols-2">
      {plan?.id && <input type="hidden" name="id" value={plan.id} />}

      <Field label="Nombre *">
        <Input name="name" defaultValue={plan?.name} required />
      </Field>
      <Field
        label="Precio"
        hint={plan?.id ? "Cambiarlo no modifica las cuotas ya vendidas." : undefined}
      >
        <Input name="price" inputMode="decimal" defaultValue={plan?.price ?? ""} />
      </Field>

      <Field label="Tipo de plan *" className="sm:col-span-2">
        <Select
          name="kind"
          value={kind}
          onChange={(e) => setKind(e.target.value as PlanValues["kind"] & string)}
        >
          <option value="FREE_PASS">Pase libre (todas las disciplinas incluidas)</option>
          <option value="SINGLE_DISCIPLINE">Una modalidad (se elige al inscribir)</option>
          <option value="MULTI_DISCIPLINE">Varias modalidades (se eligen al inscribir)</option>
        </Select>
      </Field>

      {kind === "MULTI_DISCIPLINE" && (
        <Field label="Cantidad de disciplinas *" hint="Cuántas elige el alumno.">
          <Input
            name="disciplineCount"
            type="number"
            min={2}
            defaultValue={plan?.disciplineCount ?? 2}
          />
        </Field>
      )}

      <Field
        label={kind === "FREE_PASS" ? "Disciplinas incluidas" : "Disciplinas que se pueden elegir"}
        hint="Sin marcar ninguna = todas las disciplinas activas."
        className="sm:col-span-2"
      >
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {disciplines.map((d) => (
            <Checkbox
              key={d.id}
              name="disciplineIds"
              value={d.id}
              label={d.name}
              defaultChecked={plan?.disciplineIds?.includes(d.id)}
            />
          ))}
        </div>
      </Field>

      <Field label="Duración" hint="Mensual, semestral y anual vencen el mismo día del mes.">
        <Select name="durationPreset" value={duration} onChange={(e) => setDuration(e.target.value)}>
          <option value="1">Mensual</option>
          <option value="6">Semestral</option>
          <option value="12">Anual</option>
          <option value="months">Personalizado (meses)</option>
          <option value="days">Personalizado (días)</option>
        </Select>
      </Field>
      {duration === "months" && (
        <Field label="Cantidad de meses">
          <Input
            name="durationMonths"
            type="number"
            min={1}
            defaultValue={plan?.durationMonths ?? 3}
          />
        </Field>
      )}
      {duration === "days" && (
        <Field label="Cantidad de días">
          <Input name="durationDays" type="number" min={1} defaultValue={plan?.durationDays ?? 30} />
        </Field>
      )}
      {(duration === "1" || duration === "6" || duration === "12") && <div className="hidden sm:block" />}

      <Field label="Personas que cubre" hint="1 = individual. Más de 1 = plan familiar: paga el titular.">
        <Input name="maxMembers" type="number" min={1} defaultValue={plan?.maxMembers ?? 1} />
      </Field>
      <Field label="Clases por semana" hint="0 = acceso libre.">
        <Input name="weeklyQuota" type="number" min={0} defaultValue={plan?.weeklyQuota ?? 0} />
      </Field>

      <Field label="Se vende desde" hint="Opcional: para promociones y planes especiales.">
        <Input name="availableFrom" type="date" defaultValue={plan?.availableFrom ?? ""} />
      </Field>
      <Field label="Se vende hasta" hint="Después no aparece al cobrar; las cuotas vendidas siguen.">
        <Input name="availableUntil" type="date" defaultValue={plan?.availableUntil ?? ""} />
      </Field>

      <Field label="Condiciones particulares" className="sm:col-span-2" hint="Se muestran al cobrar el plan.">
        <Textarea name="conditions" rows={2} defaultValue={plan?.conditions ?? ""} />
      </Field>

      <Field label="Descripción (landing)" className="sm:col-span-2">
        <Textarea name="description" rows={2} defaultValue={plan?.description ?? ""} />
      </Field>

      <Field label="Orden en la landing">
        <Input name="sortOrder" type="number" defaultValue={plan?.sortOrder ?? 0} />
      </Field>

      <div className="flex items-end gap-4">
        <Checkbox name="featured" label="Destacado" defaultChecked={plan?.featured ?? false} />
        <Checkbox name="active" label="Activo" defaultChecked={plan?.active ?? true} />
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
        <SubmitButton>{plan?.id ? "Guardar cambios" : "Crear plan"}</SubmitButton>
      </div>
    </form>
  );
}

// ------------------------------------------------------------------ Equipo

export type UserValues = {
  id?: string;
  name?: string;
  email?: string;
  role?: string;
  phone?: string | null;
  bio?: string | null;
  avatarUrl?: string | null;
  active?: boolean;
};

export function UserForm({ user }: { user?: UserValues }) {
  const [state, action] = useActionState(saveUserAction, idle);

  return (
    <form action={action} className="grid gap-4 p-5 sm:grid-cols-2">
      {user?.id && <input type="hidden" name="id" value={user.id} />}

      <Field label="Nombre *">
        <Input name="name" defaultValue={user?.name} required />
      </Field>
      <Field label="Email *">
        <Input name="email" type="email" defaultValue={user?.email} required />
      </Field>

      <Field label="Rol">
        <Select name="role" defaultValue={user?.role ?? "ADMIN"}>
          <option value="ADMIN">Recepción</option>
          <option value="TRAINER">Entrenador</option>
          <option value="OWNER">Dueño</option>
        </Select>
      </Field>
      <Field
        label={user?.id ? "Nueva contraseña" : "Contraseña *"}
        hint={user?.id ? "Dejala vacía para no cambiarla." : "Mínimo 8 caracteres."}
      >
        <Input name="password" type="password" autoComplete="new-password" />
      </Field>

      <Field label="Teléfono">
        <Input name="phone" defaultValue={user?.phone ?? ""} />
      </Field>
      <Field label="Foto (URL)">
        <Input name="avatarUrl" defaultValue={user?.avatarUrl ?? ""} />
      </Field>

      <Field label="Bio" className="sm:col-span-2">
        <Textarea name="bio" rows={2} defaultValue={user?.bio ?? ""} />
      </Field>

      <div className="sm:col-span-2">
        <Checkbox name="active" label="Puede ingresar al panel" defaultChecked={user?.active ?? true} />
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
        <SubmitButton>{user?.id ? "Guardar cambios" : "Crear usuario"}</SubmitButton>
      </div>
    </form>
  );
}

// ------------------------------------------------------------------ Gimnasio

export type GymValues = {
  name: string;
  tagline: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  instagram: string | null;
  whatsapp: string | null;
  logoUrl: string | null;
  heroUrl: string | null;
  allowOverdueCheckIn: boolean;
};

export function GymForm({ gym }: { gym: GymValues }) {
  const [state, action] = useActionState(saveGymAction, idle);

  return (
    <form action={action} className="grid gap-4 p-5 sm:grid-cols-2">
      <Field label="Nombre *">
        <Input name="name" defaultValue={gym.name} required />
      </Field>
      <Field label="Frase de la portada">
        <Input name="tagline" defaultValue={gym.tagline ?? ""} />
      </Field>
      <Field label="Dirección">
        <Input name="address" defaultValue={gym.address ?? ""} />
      </Field>
      <Field label="Teléfono">
        <Input name="phone" defaultValue={gym.phone ?? ""} />
      </Field>
      <Field label="Email">
        <Input name="email" type="email" defaultValue={gym.email ?? ""} />
      </Field>
      <Field label="Instagram" hint="Sin la arroba.">
        <Input name="instagram" defaultValue={gym.instagram ?? ""} />
      </Field>
      <Field label="WhatsApp" hint="Formato internacional, ej: 5491155551234.">
        <Input name="whatsapp" defaultValue={gym.whatsapp ?? ""} />
      </Field>
      <Field label="Logo (URL)">
        <Input name="logoUrl" defaultValue={gym.logoUrl ?? ""} />
      </Field>
      <Field label="Imagen de portada (URL)" className="sm:col-span-2">
        <Input name="heroUrl" defaultValue={gym.heroUrl ?? ""} />
      </Field>

      <div className="sm:col-span-2">
        <Checkbox
          name="allowOverdueCheckIn"
          label="Permitir check-in con la cuota vencida (queda registrado con aviso, en vez de bloquearse)"
          defaultChecked={gym.allowOverdueCheckIn}
        />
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
        <SubmitButton>Guardar</SubmitButton>
      </div>
    </form>
  );
}
