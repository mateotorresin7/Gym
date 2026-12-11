"use client";

import { useActionState, useEffect, useRef, useState } from "react";

import { savePromotionAction } from "@/lib/actions/promotions";
import { idle } from "@/lib/actions/types";
import {
  PROMOTION_AUDIENCE_LABEL,
  PROMOTION_KIND_LABEL,
  type PromotionAudienceValue,
  type PromotionKindValue,
} from "@/lib/promotions";
import { SubmitButton } from "./submit-button";
import { Alert, Checkbox, Field, Input, Select } from "./ui";

export type PromotionValues = {
  id: string;
  name: string;
  description: string | null;
  kind: PromotionKindValue;
  value: number | null;
  buyQty: number | null;
  payQty: number | null;
  audience: PromotionAudienceValue;
  validFrom: string | null;
  validUntil: string | null;
  firstQuotaOnly: boolean;
  oncePerMember: boolean;
  active: boolean;
  planIds: string[];
  memberIds: string[];
};

type Option = { id: string; label: string };

export function PromotionForm({
  promotion,
  plans,
  members,
}: {
  promotion?: PromotionValues;
  plans: Option[];
  members: Option[];
}) {
  const [state, action] = useActionState(savePromotionAction, idle);
  const [kind, setKind] = useState<PromotionKindValue>(promotion?.kind ?? "PERCENT");
  const [audience, setAudience] = useState<PromotionAudienceValue>(promotion?.audience ?? "ALL");
  const [formKey, setFormKey] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);

  // Al crear, el formulario queda vacío para la siguiente.
  useEffect(() => {
    if (promotion?.id || !state.ok) return;
    formRef.current?.reset();
    setKind("PERCENT");
    setAudience("ALL");
    setFormKey((k) => k + 1);
  }, [state, promotion?.id]);

  const group = kind === "BUY_X_PAY_Y";

  return (
    <form ref={formRef} action={action} className="space-y-4 p-5">
      {promotion?.id && <input type="hidden" name="id" value={promotion.id} />}

      <Field label="Nombre *">
        <Input name="name" required defaultValue={promotion?.name} placeholder="50 % por referido" />
      </Field>
      <Field label="Descripción" hint="Uso interno: condiciones, quién la autorizó…">
        <Input name="description" defaultValue={promotion?.description ?? ""} />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tipo de descuento">
          <Select name="kind" value={kind} onChange={(e) => setKind(e.target.value as PromotionKindValue)}>
            {Object.entries(PROMOTION_KIND_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        {group ? (
          <div className="grid grid-cols-2 gap-2">
            <Field label="Lleva (personas)">
              <Input name="buyQty" inputMode="numeric" defaultValue={promotion?.buyQty ?? 3} />
            </Field>
            <Field label="Paga">
              <Input name="payQty" inputMode="numeric" defaultValue={promotion?.payQty ?? 2} />
            </Field>
          </div>
        ) : (
          <Field label={kind === "PERCENT" ? "Porcentaje" : "Importe ($)"}>
            <Input
              name="value"
              inputMode="decimal"
              required
              defaultValue={promotion?.value ?? ""}
              placeholder={kind === "PERCENT" ? "50" : "5000"}
            />
          </Field>
        )}
      </div>
      {group && (
        <p className="-mt-2 text-xs text-ink-500">
          Para planes familiares: si el grupo llega a esa cantidad de personas, paga esa
          proporción del precio del plan (3x2 = paga 2/3).
        </p>
      )}

      <Field label="A quién aplica">
        <Select
          name="audience"
          value={group ? "FAMILY" : audience}
          disabled={group}
          onChange={(e) => setAudience(e.target.value as PromotionAudienceValue)}
        >
          {Object.entries(PROMOTION_AUDIENCE_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
        {group && <input type="hidden" name="audience" value="FAMILY" />}
      </Field>
      {!group && audience === "REFERRER" && (
        <p className="-mt-2 text-xs text-ink-500">
          Cada alumno que trajo inscribirse a alguien (cargado en «cómo llegó») gana un
          descuento por cada referido. Con fecha de inicio, cuentan los que llegaron desde ese día.
        </p>
      )}
      {!group && audience === "SELECTED" && (
        <MemberPicker key={formKey} options={members} initial={promotion?.memberIds ?? []} />
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Desde" hint="Vacío = desde ya.">
          <Input name="validFrom" type="date" defaultValue={promotion?.validFrom ?? ""} />
        </Field>
        <Field label="Hasta" hint="Vacío = sin vencimiento.">
          <Input name="validUntil" type="date" defaultValue={promotion?.validUntil ?? ""} />
        </Field>
      </div>

      <Field label="Planes" hint="Ninguno marcado = todos los planes.">
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {plans.map((p) => (
            <Checkbox
              key={p.id}
              name="planIds"
              value={p.id}
              label={p.label}
              defaultChecked={promotion?.planIds.includes(p.id)}
            />
          ))}
        </div>
      </Field>

      <div className="space-y-2">
        <Checkbox
          name="firstQuotaOnly"
          label="Sólo en la primera cuota del alumno (inscripción)"
          defaultChecked={promotion?.firstQuotaOnly}
        />
        <Checkbox
          name="oncePerMember"
          label="Una sola vez por alumno"
          defaultChecked={promotion?.oncePerMember}
        />
        <Checkbox name="active" label="Activa" defaultChecked={promotion?.active ?? true} />
      </div>

      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.ok && state.message && <Alert tone="success">{state.message}</Alert>}

      <SubmitButton className="w-full" pendingLabel="Guardando…">
        {promotion?.id ? "Guardar cambios" : "Crear promoción"}
      </SubmitButton>
    </form>
  );
}

function MemberPicker({ options, initial }: { options: Option[]; initial: string[] }) {
  const [selected, setSelected] = useState<string[]>(initial);
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const matches = q
    ? options.filter((o) => o.label.toLowerCase().includes(q) && !selected.includes(o.id)).slice(0, 8)
    : [];

  return (
    <Field label="Alumnos" hint={`${selected.length} elegidos.`}>
      {selected.map((id) => (
        <input key={id} type="hidden" name="memberIds" value={id} />
      ))}
      <div className="mb-2 flex flex-wrap gap-2">
        {selected.map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => setSelected((s) => s.filter((x) => x !== id))}
            className="rounded-full bg-ink-800 px-3 py-1 text-xs text-ink-100 hover:bg-rose-950 hover:text-rose-200"
          >
            {options.find((o) => o.id === id)?.label ?? "Alumno"} ✕
          </button>
        ))}
      </div>
      <Input
        placeholder="Buscar alumno por nombre o DNI…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {matches.length > 0 && (
        <ul className="mt-1 divide-y divide-ink-850 rounded-lg ring-1 ring-ink-700">
          {matches.map((o) => (
            <li key={o.id}>
              <button
                type="button"
                onClick={() => {
                  setSelected((s) => [...s, o.id]);
                  setQuery("");
                }}
                className="w-full px-3 py-2 text-left text-sm text-ink-200 hover:bg-ink-800"
              >
                {o.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Field>
  );
}
