"use client";

import { useEffect, useState } from "react";

import { Field, Input, Select } from "./ui";

export type PlanOption = {
  id: string;
  name: string;
  /** Precio ya formateado. */
  price: string;
  priceValue: number;
  durationLabel: string;
  kind: "FREE_PASS" | "SINGLE_DISCIPLINE" | "MULTI_DISCIPLINE";
  /** Disciplinas del plan; vacío = todas. */
  disciplineIds: string[];
  disciplineCount: number | null;
  maxMembers: number;
  conditions: string | null;
};

type Option = { id: string; name: string };
export type PlanSelection = { planId: string; groupSize: number };
type Person = { id: string; label: string };

/**
 * Campos para elegir el plan de una cuota: el plan y, según su tipo, la
 * disciplina (individual), las disciplinas (varias modalidades) o los demás
 * integrantes (familiar). Se usa en el alta del alumno y en la renovación.
 */
export function PlanFields({
  plans,
  disciplines,
  members = [],
  excludeMemberId,
  optional = false,
  initialPlanId,
  initialDisciplineId,
  onChange,
}: {
  plans: PlanOption[];
  disciplines: Option[];
  members?: Person[];
  /** El propio alumno, que no puede figurar como integrante de su grupo. */
  excludeMemberId?: string;
  optional?: boolean;
  /** Plan y disciplina de partida (al cambiar el plan de una cuota). */
  initialPlanId?: string;
  initialDisciplineId?: string | null;
  /** Avisa el plan elegido y el tamaño del grupo (para sugerir promociones). */
  onChange?: (selection: PlanSelection) => void;
}) {
  const [planId, setPlanId] = useState(
    plans.find((p) => p.id === initialPlanId)?.id ?? (optional ? "" : (plans[0]?.id ?? "")),
  );
  const [groupExtra, setGroupExtra] = useState(0);
  const plan = plans.find((p) => p.id === planId);

  useEffect(() => {
    onChange?.({ planId, groupSize: 1 + groupExtra });
    // onChange suele ser una función nueva en cada render: no la seguimos.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planId, groupExtra]);

  const allowed = plan?.disciplineIds.length
    ? disciplines.filter((d) => plan.disciplineIds.includes(d.id))
    : disciplines;

  return (
    <>
      <Field label="Plan" className="sm:col-span-2">
        <Select
          name="planId"
          required={!optional}
          value={planId}
          onChange={(e) => {
            setPlanId(e.target.value);
            setGroupExtra(0);
          }}
        >
          {optional && <option value="">Sin plan por ahora</option>}
          {plans.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} — {p.price} ({p.durationLabel})
            </option>
          ))}
        </Select>
        {plan?.conditions && (
          <p className="mt-1.5 rounded-md bg-ink-900 px-2.5 py-1.5 text-xs text-ink-300">
            Condiciones: {plan.conditions}
          </p>
        )}
      </Field>

      {plan?.kind === "FREE_PASS" && plan.disciplineIds.length > 0 && (
        <p className="text-xs text-ink-400 sm:col-span-2">
          Incluye: {allowed.map((d) => d.name).join(", ")}.
        </p>
      )}

      {plan?.kind === "SINGLE_DISCIPLINE" && (
        <Field label="Disciplina *" hint="El plan individual entrena una sola disciplina." className="sm:col-span-2">
          <Select
            name="disciplineId"
            required
            defaultValue={(plan.id === initialPlanId && initialDisciplineId) || ""}
            key={`single-${plan.id}`}
          >
            <option value="" disabled>
              Elegí una disciplina
            </option>
            {allowed.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
        </Field>
      )}

      {plan?.kind === "MULTI_DISCIPLINE" && (
        <MultiDisciplinePicker key={`multi-${plan.id}`} options={allowed} count={plan.disciplineCount ?? 2} />
      )}

      {plan && plan.maxMembers > 1 && (
        <GroupPicker
          key={`group-${plan.id}`}
          max={plan.maxMembers - 1}
          options={members.filter((m) => m.id !== excludeMemberId)}
          onCountChange={setGroupExtra}
        />
      )}
    </>
  );
}

function MultiDisciplinePicker({ options, count }: { options: Option[]; count: number }) {
  const [selected, setSelected] = useState<string[]>([]);

  const toggle = (id: string) =>
    setSelected((s) =>
      s.includes(id) ? s.filter((x) => x !== id) : s.length >= count ? s : [...s, id],
    );

  return (
    <Field
      label={`Disciplinas * (elegí ${count})`}
      hint={`${selected.length} de ${count} elegidas.`}
      className="sm:col-span-2"
    >
      <div className="flex flex-wrap gap-2">
        {options.map((d) => {
          const on = selected.includes(d.id);
          return (
            <label
              key={d.id}
              className={
                "cursor-pointer rounded-lg px-3 py-2 text-sm ring-1 ring-inset " +
                (on
                  ? "bg-brand-600/20 text-brand-200 ring-brand-500/40"
                  : "bg-ink-900 text-ink-300 ring-ink-700")
              }
            >
              <input
                type="checkbox"
                name="disciplineIds"
                value={d.id}
                checked={on}
                onChange={() => toggle(d.id)}
                className="sr-only"
              />
              {d.name}
            </label>
          );
        })}
      </div>
    </Field>
  );
}

function GroupPicker({
  max,
  options,
  onCountChange,
}: {
  max: number;
  options: Person[];
  onCountChange: (count: number) => void;
}) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  useEffect(() => onCountChange(selected.length), [selected.length, onCountChange]);
  const q = query.trim().toLowerCase();
  const matches = q
    ? options.filter((o) => o.label.toLowerCase().includes(q) && !selected.includes(o.id)).slice(0, 8)
    : [];

  return (
    <Field
      label={`Integrantes del grupo familiar (hasta ${max} más)`}
      hint="Este alumno es el titular y paga la cuota del grupo; los demás quedan con la misma vigencia."
      className="sm:col-span-2"
    >
      {selected.map((id) => (
        <input key={id} type="hidden" name="groupMemberIds" value={id} />
      ))}
      <div className="mb-2 flex flex-wrap gap-2">
        {selected.map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => setSelected((s) => s.filter((x) => x !== id))}
            className="rounded-full bg-ink-800 px-3 py-1 text-xs text-ink-100 hover:bg-rose-950 hover:text-rose-200"
          >
            {options.find((o) => o.id === id)?.label} ✕
          </button>
        ))}
      </div>
      {selected.length < max && (
        <>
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
        </>
      )}
    </Field>
  );
}
