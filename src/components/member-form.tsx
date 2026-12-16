"use client";

import { useActionState, useState } from "react";

import { createMemberAction, updateMemberAction } from "@/lib/actions/members";
import { idle } from "@/lib/actions/types";
import { GUARDIAN_RELATIONSHIPS, REFERRAL_OPTIONS } from "@/lib/referral";
import { ageFrom, isMinor, toDateInput } from "@/lib/utils";
import { keepValues } from "./keep-values";
import { PhotoPicker } from "./photo-picker";
import type { PromotionRule } from "@/lib/promotions";
import { PlanFields, type PlanOption, type PlanSelection } from "./plan-fields";
import { PromotionPicker } from "./promotion-picker";
import { SubmitButton } from "./submit-button";
import {
  Alert,
  Card,
  CardHeader,
  Checkbox,
  Field,
  Input,
  Select,
  Textarea,
} from "./ui";

export type MemberFormValues = {
  id?: string;
  dni?: string | null;
  firstName?: string;
  lastName?: string;
  email?: string | null;
  phone?: string | null;
  birthDate?: string | null;
  address?: string | null;
  emergencyName?: string | null;
  emergencyPhone?: string | null;
  medicalNotes?: string | null;
  notes?: string | null;
  photoUrl?: string | null;
  referralSource?: string | null;
  referralDetail?: string | null;
  referredByMemberId?: string | null;
  referredByUserId?: string | null;
  guardianName?: string | null;
  guardianDni?: string | null;
  guardianPhone?: string | null;
  guardianEmail?: string | null;
  guardianRelationship?: string | null;
};

export type PersonOption = { id: string; label: string };

export function MemberForm({
  member,
  plans,
  disciplines,
  members = [],
  staff = [],
  promotions = [],
  today,
  leadId,
}: {
  member?: MemberFormValues;
  /** Interesado (clase de prueba) del que salen los datos: queda vinculado. */
  leadId?: string;
  /** Promociones vigentes, para sugerirlas en la primera cuota. */
  promotions?: PromotionRule[];
  /** Hoy (YYYY-MM-DD) según el servidor. */
  today?: string;
  plans?: PlanOption[];
  disciplines?: { id: string; name: string }[];
  /** Alumnos que pueden figurar como "quién lo recomendó". */
  members?: PersonOption[];
  staff?: PersonOption[];
}) {
  const editing = Boolean(member?.id);
  const [state, action, pending] = useActionState(
    editing ? updateMemberAction : createMemberAction,
    idle,
  );
  const [birthDate, setBirthDate] = useState(
    member?.birthDate ? toDateInput(member.birthDate) : "",
  );
  const [referral, setReferral] = useState(member?.referralSource ?? "");
  const [selection, setSelection] = useState<PlanSelection>({ planId: "", groupSize: 1 });
  const [promotionId, setPromotionId] = useState("");
  const minor = isMinor(birthDate ? `${birthDate}T12:00:00` : null);
  // Alumnos traídos del sistema anterior: se completan de a poco.
  const dniPending = editing && !member?.dni;
  const guardianPending = editing && !(member?.guardianName && member?.guardianPhone);

  return (
    <form onSubmit={keepValues(action)} className="space-y-5">
      {member?.id && <input type="hidden" name="id" value={member.id} />}
      {leadId && <input type="hidden" name="leadId" value={leadId} />}

      <Card>
        <CardHeader title="Datos personales" />
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <Field
            label={dniPending ? "DNI (pendiente)" : "DNI *"}
            hint={dniPending ? "Sin DNI no puede registrarse en el kiosco por DNI ni reservar online." : undefined}
          >
            <Input
              name="dni"
              defaultValue={member?.dni ?? ""}
              inputMode="numeric"
              placeholder="30123456"
              required={!dniPending}
            />
          </Field>
          <Field label="Fecha de nacimiento">
            <Input
              name="birthDate"
              type="date"
              value={birthDate}
              onChange={(e) => setBirthDate(e.target.value)}
            />
          </Field>
          <Field label="Nombre *">
            <Input name="firstName" defaultValue={member?.firstName} required />
          </Field>
          <Field label="Apellido *">
            <Input name="lastName" defaultValue={member?.lastName} required />
          </Field>
          <Field label="Email">
            <Input name="email" type="email" defaultValue={member?.email ?? ""} />
          </Field>
          <Field label="Teléfono">
            <Input name="phone" defaultValue={member?.phone ?? ""} />
          </Field>
          <Field label="Domicilio" className="sm:col-span-2">
            <Input name="address" defaultValue={member?.address ?? ""} />
          </Field>
          <Field label="Foto" className="sm:col-span-2" hint="Desde un archivo o, en celular y tablet, con la cámara.">
            <PhotoPicker currentUrl={member?.photoUrl} />
          </Field>
        </div>
      </Card>

      {minor && (
        <Card className="ring-1 ring-amber-500/30">
          <CardHeader
            title="Tutor o responsable legal"
            description={`El alumno tiene ${ageFrom(`${birthDate}T12:00:00`)} años: ${guardianPending ? "faltan los datos del tutor" : "los datos del tutor son obligatorios"}.`}
          />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <Field label="Nombre y apellido *">
              <Input name="guardianName" defaultValue={member?.guardianName ?? ""} required={!guardianPending} />
            </Field>
            <Field label="Parentesco">
              <Select name="guardianRelationship" defaultValue={member?.guardianRelationship ?? ""}>
                <option value="">Elegí…</option>
                {GUARDIAN_RELATIONSHIPS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="DNI">
              <Input name="guardianDni" inputMode="numeric" defaultValue={member?.guardianDni ?? ""} />
            </Field>
            <Field label="Teléfono *">
              <Input name="guardianPhone" defaultValue={member?.guardianPhone ?? ""} required={!guardianPending} />
            </Field>
            <Field label="Email" className="sm:col-span-2">
              <Input name="guardianEmail" type="email" defaultValue={member?.guardianEmail ?? ""} />
            </Field>
          </div>
        </Card>
      )}

      <Card>
        <CardHeader title="¿Cómo conoció la academia?" />
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <Field label="Origen" className={referral === "" ? "sm:col-span-2" : undefined}>
            <Select
              name="referralSource"
              value={referral}
              onChange={(e) => setReferral(e.target.value)}
            >
              <option value="">Sin dato</option>
              {REFERRAL_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </Field>
          {referral === "MEMBER" && (
            <PersonPicker
              label="¿Qué alumno lo recomendó? *"
              name="referredByMemberId"
              options={members.filter((m) => m.id !== member?.id)}
              defaultValue={member?.referredByMemberId ?? ""}
            />
          )}
          {referral === "STAFF" && (
            <Field label="¿Quién lo recomendó? *">
              <Select name="referredByUserId" required defaultValue={member?.referredByUserId ?? ""}>
                <option value="" disabled>
                  Elegí…
                </option>
                {staff.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.label}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {(referral === "ADVERTISING" || referral === "SOCIAL_MEDIA" || referral === "OTHER") && (
            <Field
              label="Detalle"
              hint={
                referral === "SOCIAL_MEDIA"
                  ? "Instagram, TikTok, Facebook…"
                  : referral === "ADVERTISING"
                    ? "Qué anuncio o campaña."
                    : "Cómo se enteró."
              }
            >
              <Input name="referralDetail" defaultValue={member?.referralDetail ?? ""} />
            </Field>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader title="Emergencias y salud" />
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <Field label="Contacto de emergencia">
            <Input name="emergencyName" defaultValue={member?.emergencyName ?? ""} />
          </Field>
          <Field label="Teléfono de emergencia">
            <Input name="emergencyPhone" defaultValue={member?.emergencyPhone ?? ""} />
          </Field>
          <Field
            label="Observaciones médicas"
            className="sm:col-span-2"
            hint="Lesiones, patologías o cualquier dato que el entrenador deba saber."
          >
            <Textarea name="medicalNotes" rows={3} defaultValue={member?.medicalNotes ?? ""} />
          </Field>
          <Field label="Notas internas" className="sm:col-span-2">
            <Textarea name="notes" rows={2} defaultValue={member?.notes ?? ""} />
          </Field>
        </div>
      </Card>

      {!editing && plans && plans.length > 0 && (
        <Card>
          <CardHeader
            title="Primera cuota (opcional)"
            description="Podés asignar el plan ahora o hacerlo después desde la ficha del alumno."
          />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <PlanFields
              plans={plans}
              disciplines={disciplines ?? []}
              members={members}
              optional
              onChange={setSelection}
            />
            {today && (
              <PromotionPicker
                rules={promotions}
                // Alta: todavía no hay cuotas ni referidos; cuenta cómo llegó.
                base={{
                  today,
                  memberId: null,
                  referred: referral === "MEMBER" || referral === "STAFF",
                  hasPriorQuota: false,
                  usedPromotionIds: [],
                  availableReferrals: {},
                }}
                plans={plans}
                selection={selection}
                value={promotionId}
                onChange={setPromotionId}
              />
            )}
            <Field label="Inicio">
              <Input name="startDate" type="date" defaultValue={toDateInput(new Date())} />
            </Field>
            <Field label="Precio de la cuota" hint="Vacío = precio del plan.">
              <Input name="amount" inputMode="decimal" placeholder="Precio del plan" />
            </Field>
            <Field label="Cobrado ahora" hint="Vacío = el total. Si paga menos, el resto queda como deuda.">
              <Input name="paidAmount" inputMode="decimal" placeholder="Total" />
            </Field>
            <Field label="Medio de pago">
              <Select name="method" defaultValue="CASH">
                <option value="CASH">Efectivo</option>
                <option value="TRANSFER">Transferencia</option>
                <option value="CARD">Tarjeta / débito</option>
                <option value="MERCADOPAGO">Mercado Pago</option>
                <option value="OTHER">Otro</option>
              </Select>
            </Field>
            <div className="sm:col-span-2">
              <Checkbox
                name="registerPayment"
                label="Registrar el pago de esta cuota (destildado: queda toda como deuda)"
                defaultChecked
              />
            </div>
          </div>
        </Card>
      )}

      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.ok && state.message && <Alert tone="success">{state.message}</Alert>}

      <div className="flex justify-end gap-2">
        <SubmitButton size="lg" disabled={pending}>
          {pending ? "Guardando…" : editing ? "Guardar cambios" : "Dar de alta"}
        </SubmitButton>
      </div>
    </form>
  );
}

/**
 * Selector con buscador para listas largas (alumnos): se filtra escribiendo
 * nombre o DNI y se elige en la lista.
 */
function PersonPicker({
  label,
  name,
  options,
  defaultValue,
}: {
  label: string;
  name: string;
  options: PersonOption[];
  defaultValue?: string;
}) {
  const [query, setQuery] = useState("");
  const [value, setValue] = useState(defaultValue ?? "");
  const q = query.trim().toLowerCase();
  const filtered = q
    ? options.filter((o) => o.label.toLowerCase().includes(q) || o.id === value)
    : options;

  return (
    <Field label={label}>
      <Input
        placeholder="Buscar por nombre o DNI…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className="mb-2"
      />
      <Select name={name} required value={value} onChange={(e) => setValue(e.target.value)}>
        <option value="" disabled>
          {filtered.length ? "Elegí…" : "Sin resultados"}
        </option>
        {filtered.slice(0, 200).map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </Select>
    </Field>
  );
}
