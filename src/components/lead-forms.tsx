"use client";

import { useActionState, useMemo, useState } from "react";

import {
  requestTrialAction,
  saveLeadAction,
  scheduleTrialAction,
  sendLeadFollowupAction,
} from "@/lib/actions/leads";
import { idle } from "@/lib/actions/types";
import { REFERRAL_OPTIONS } from "@/lib/referral";
import { SubmitButton } from "./submit-button";
import { Alert, Checkbox, Field, Input, Select, Textarea } from "./ui";

export type TrialSlot = {
  id: string;
  label: string; // "mar 15/12 19:00 · Boxeo — Técnica (3 lugares)"
  disciplineId: string;
  full: boolean;
};

export type LeadValues = {
  id: string;
  firstName: string;
  lastName: string;
  dni: string | null;
  email: string | null;
  phone: string | null;
  birthDate: string | null;
  disciplineId: string | null;
  referralSource: string | null;
  referralDetail: string | null;
  notes: string | null;
};

type Option = { id: string; name: string };

/** Turnos filtrados por la disciplina elegida (o todos si no eligió). */
function SlotSelect({
  slots,
  disciplineId,
  name = "trialSessionId",
  optional = true,
}: {
  slots: TrialSlot[];
  disciplineId: string;
  name?: string;
  optional?: boolean;
}) {
  const visible = useMemo(
    () => (disciplineId ? slots.filter((s) => s.disciplineId === disciplineId) : slots),
    [slots, disciplineId],
  );
  return (
    <Select name={name} defaultValue="" required={!optional}>
      <option value="">{optional ? "Sin agendar todavía" : "Elegí un turno"}</option>
      {visible.map((s) => (
        <option key={s.id} value={s.id} disabled={s.full}>
          {s.label}
          {s.full ? " — completo" : ""}
        </option>
      ))}
    </Select>
  );
}

export function LeadForm({
  lead,
  disciplines,
  slots,
}: {
  lead?: LeadValues;
  disciplines: Option[];
  slots: TrialSlot[];
}) {
  const [state, action] = useActionState(saveLeadAction, idle);
  const [disciplineId, setDisciplineId] = useState(lead?.disciplineId ?? "");
  const [referral, setReferral] = useState(lead?.referralSource ?? "");

  return (
    <form action={action} className="grid gap-4 p-5 sm:grid-cols-2">
      {lead && <input type="hidden" name="id" value={lead.id} />}
      <Field label="Nombre *">
        <Input name="firstName" defaultValue={lead?.firstName} required />
      </Field>
      <Field label="Apellido *">
        <Input name="lastName" defaultValue={lead?.lastName} required />
      </Field>
      <Field label="Teléfono / WhatsApp">
        <Input name="phone" defaultValue={lead?.phone ?? ""} />
      </Field>
      <Field label="Email">
        <Input name="email" type="email" defaultValue={lead?.email ?? ""} />
      </Field>
      <Field label="DNI" hint="Opcional: se pide al inscribirse.">
        <Input name="dni" inputMode="numeric" defaultValue={lead?.dni ?? ""} />
      </Field>
      <Field label="Fecha de nacimiento">
        <Input name="birthDate" type="date" defaultValue={lead?.birthDate ?? ""} />
      </Field>
      <Field label="Qué quiere probar">
        <Select name="disciplineId" value={disciplineId} onChange={(e) => setDisciplineId(e.target.value)}>
          <option value="">Todavía no sabe</option>
          {disciplines.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Cómo nos conoció">
        <Select name="referralSource" value={referral} onChange={(e) => setReferral(e.target.value)}>
          <option value="">—</option>
          {REFERRAL_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      </Field>
      {referral && (
        <Field label="Detalle" hint="Quién lo recomendó, qué red, qué anuncio…" className="sm:col-span-2">
          <Input name="referralDetail" defaultValue={lead?.referralDetail ?? ""} />
        </Field>
      )}
      {!lead && (
        <>
          <Field label="Clase de prueba" className="sm:col-span-2">
            <SlotSelect slots={slots} disciplineId={disciplineId} />
          </Field>
          <div className="sm:col-span-2">
            <Checkbox name="notify" label="Mandarle la confirmación por mail (si tiene email)" defaultChecked />
          </div>
        </>
      )}
      <Field label="Notas" className="sm:col-span-2">
        <Textarea name="notes" rows={2} defaultValue={lead?.notes ?? ""} placeholder="Experiencia previa, lesiones, horarios que le sirven…" />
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
        <SubmitButton pendingLabel="Guardando…">{lead ? "Guardar cambios" : "Registrar interesado"}</SubmitButton>
      </div>
    </form>
  );
}

export function ScheduleTrialForm({
  leadId,
  slots,
  disciplineId,
  hasEmail,
}: {
  leadId: string;
  slots: TrialSlot[];
  disciplineId: string | null;
  hasEmail: boolean;
}) {
  const [state, action] = useActionState(scheduleTrialAction, idle);
  const [all, setAll] = useState(!disciplineId);
  return (
    <form action={action} className="space-y-3 p-5">
      <input type="hidden" name="id" value={leadId} />
      <SlotSelect slots={slots} disciplineId={all ? "" : (disciplineId ?? "")} optional={false} />
      {disciplineId && (
        <Checkbox label="Ver turnos de todas las disciplinas" checked={all} onChange={(e) => setAll(e.target.checked)} />
      )}
      {hasEmail && <Checkbox name="notify" label="Mandarle la confirmación por mail" defaultChecked />}
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.ok && state.message && <Alert tone="success">{state.message}</Alert>}
      <SubmitButton size="sm" className="w-full" pendingLabel="Agendando…">
        Agendar clase de prueba
      </SubmitButton>
    </form>
  );
}

export function FollowupButton({ leadId }: { leadId: string }) {
  const [state, action] = useActionState(sendLeadFollowupAction, idle);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="id" value={leadId} />
      <SubmitButton size="sm" variant="secondary" pendingLabel="Enviando…">
        Mandar seguimiento por mail
      </SubmitButton>
      {state.error && <p className="text-xs text-rose-400">{state.error}</p>}
      {state.ok && state.message && <p className="text-xs text-emerald-400">{state.message}</p>}
    </form>
  );
}

// ------------------------------------------------------------ Sitio público

export function PublicTrialForm({ disciplines, slots }: { disciplines: Option[]; slots: TrialSlot[] }) {
  const [state, action] = useActionState(requestTrialAction, idle);
  const [disciplineId, setDisciplineId] = useState("");

  if (state.ok) {
    return (
      <div className="rounded-2xl bg-emerald-500/10 p-6 text-center ring-1 ring-emerald-500/30">
        <p className="text-lg font-black text-white">¡Gracias!</p>
        <p className="mt-1 text-sm text-emerald-200">{state.message}</p>
      </div>
    );
  }

  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      {/* Trampa para bots: oculto para las personas. */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
      <Field label="Nombre *">
        <Input name="firstName" required autoComplete="given-name" />
      </Field>
      <Field label="Apellido *">
        <Input name="lastName" required autoComplete="family-name" />
      </Field>
      <Field label="WhatsApp">
        <Input name="phone" type="tel" autoComplete="tel" />
      </Field>
      <Field label="Email">
        <Input name="email" type="email" autoComplete="email" />
      </Field>
      <Field label="¿Qué querés probar?">
        <Select name="disciplineId" value={disciplineId} onChange={(e) => setDisciplineId(e.target.value)}>
          <option value="">No sé todavía</option>
          {disciplines.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="¿Qué día?">
        <SlotSelect slots={slots} disciplineId={disciplineId} />
      </Field>
      <Field label="¿Cómo nos conociste?">
        <Select name="referralSource" defaultValue="">
          <option value="">—</option>
          {REFERRAL_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Algo que quieras contarnos">
        <Input name="notes" maxLength={500} placeholder="Experiencia, lesiones, horarios…" />
      </Field>
      {state.error && (
        <div className="sm:col-span-2">
          <Alert tone="error">{state.error}</Alert>
        </div>
      )}
      <div className="sm:col-span-2">
        <SubmitButton className="w-full" pendingLabel="Enviando…">
          Quiero mi clase de prueba
        </SubmitButton>
        <p className="mt-2 text-center text-xs text-ink-500">
          Dejanos un WhatsApp o un email para confirmarte. No compartimos tus datos.
        </p>
      </div>
    </form>
  );
}
