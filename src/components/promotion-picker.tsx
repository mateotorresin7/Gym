"use client";

import {
  checkPromotion,
  promotionBenefit,
  type PromotionContext,
  type PromotionRule,
} from "@/lib/promotions";
import type { PlanOption, PlanSelection } from "./plan-fields";
import { Field } from "./ui";

export type PromotionBaseContext = Omit<PromotionContext, "planId" | "planMaxMembers" | "groupSize">;

const money = (n: number) => `$ ${Math.round(n).toLocaleString("es-AR")}`;

/**
 * Sugiere las promociones que aplican a la cuota que se está cobrando. El
 * servidor las vuelve a evaluar al guardar: esto sólo ayuda a elegir.
 */
export function PromotionPicker({
  rules,
  base,
  plans,
  selection,
  value,
  onChange,
}: {
  rules: PromotionRule[];
  base: PromotionBaseContext;
  plans: PlanOption[];
  selection: PlanSelection;
  value: string;
  onChange: (promotionId: string) => void;
}) {
  const plan = plans.find((p) => p.id === selection.planId);
  if (!plan || rules.length === 0) return <input type="hidden" name="promotionId" value="" />;

  const ctx: PromotionContext = {
    ...base,
    planId: plan.id,
    planMaxMembers: plan.maxMembers,
    groupSize: selection.groupSize,
  };
  const checked = rules.map((rule) => ({ rule, check: checkPromotion(rule, ctx, plan.priceValue) }));
  const applicable = checked.filter((c) => c.check.ok);
  const others = checked.filter((c) => !c.check.ok);
  // Si la elegida dejó de aplicar (cambió el plan o el grupo), no se envía.
  const current = applicable.some((c) => c.rule.id === value) ? value : "";

  return (
    <Field
      label="Promoción"
      hint={
        applicable.length
          ? "Sobre el precio de lista. Se registra en la cuota cuál se usó."
          : "Ninguna promoción aplica a este plan y alumno."
      }
      className="sm:col-span-2"
    >
      <input type="hidden" name="promotionId" value={current} />
      {applicable.length > 0 && (
        <div className="space-y-1.5">
          <Option checked={current === ""} onSelect={() => onChange("")}>
            <span className="text-ink-200">Sin promoción</span>
          </Option>
          {applicable.map(({ rule, check }) => {
            const discount = check.ok ? check.discount : 0;
            return (
              <Option key={rule.id} checked={current === rule.id} onSelect={() => onChange(rule.id)}>
                <span className="font-semibold text-white">{rule.name}</span>
                <span className="ml-2 rounded bg-emerald-950 px-1.5 py-0.5 text-[11px] font-bold text-emerald-300">
                  {promotionBenefit(rule)}
                </span>
                <span className="ml-2 text-ink-300">
                  −{money(discount)} → paga {money(plan.priceValue - discount)}
                </span>
              </Option>
            );
          })}
        </div>
      )}
      {others.length > 0 && (
        <details className="mt-2 text-xs text-ink-400">
          <summary className="cursor-pointer">No aplican ({others.length})</summary>
          <ul className="mt-1 space-y-0.5">
            {others.map(({ rule, check }) => (
              <li key={rule.id}>
                <span className="text-ink-300">{rule.name}:</span> {check.ok ? "" : check.reason}
              </li>
            ))}
          </ul>
        </details>
      )}
    </Field>
  );
}

function Option({
  checked,
  onSelect,
  children,
}: {
  checked: boolean;
  onSelect: () => void;
  children: React.ReactNode;
}) {
  return (
    <label
      className={
        "flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm ring-1 ring-inset " +
        (checked ? "bg-brand-600/15 ring-brand-500/50" : "bg-ink-900 ring-ink-700 hover:ring-ink-600")
      }
    >
      <input type="radio" checked={checked} onChange={onSelect} className="accent-brand-500" />
      <span className="flex flex-wrap items-center">{children}</span>
    </label>
  );
}
