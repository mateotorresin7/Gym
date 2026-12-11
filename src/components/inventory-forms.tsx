"use client";

import { useActionState, useEffect, useMemo, useRef, useState } from "react";

import {
  addVariantAction,
  createSaleAction,
  moveStockAction,
  saveProductAction,
} from "@/lib/actions/inventory";
import { idle, type ActionState } from "@/lib/actions/types";
import { formatMoney } from "@/lib/utils";
import { SubmitButton } from "./submit-button";
import { Alert, Button, Checkbox, Field, Input, Select, Textarea } from "./ui";

const METHODS = [
  { value: "CASH", label: "Efectivo" },
  { value: "TRANSFER", label: "Transferencia" },
  { value: "CARD", label: "Tarjeta / débito" },
  { value: "MERCADOPAGO", label: "Mercado Pago" },
  { value: "OTHER", label: "Otro" },
];

function Feedback({ state }: { state: ActionState }) {
  return (
    <>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.ok && state.message && <Alert tone="success">{state.message}</Alert>}
    </>
  );
}

function useResetOnSuccess(state: ActionState) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) ref.current?.reset();
  }, [state]);
  return ref;
}

export type ProductValues = {
  id: string;
  name: string;
  category: string | null;
  description: string | null;
  price: string;
  cost: string | null;
  minStock: number;
  active: boolean;
};

export function ProductForm({ product, categories }: { product?: ProductValues; categories: string[] }) {
  const [state, action] = useActionState(saveProductAction, idle);
  const ref = useResetOnSuccess(product ? idle : state);
  return (
    <form ref={ref} action={action} className="grid gap-4 p-5 sm:grid-cols-2">
      {product && <input type="hidden" name="id" value={product.id} />}
      <Field label="Nombre *" className="sm:col-span-2">
        <Input name="name" defaultValue={product?.name} required placeholder="Remera Warriors, Guantes 14 oz, Agua 500 ml…" />
      </Field>
      <Field label="Categoría">
        <Input name="category" list="product-categories" defaultValue={product?.category ?? ""} placeholder="Indumentaria, Equipamiento, Bebidas…" />
        <datalist id="product-categories">
          {categories.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </Field>
      <Field label="Avisar con stock en" hint="Alerta de reposición por talle.">
        <Input name="minStock" type="number" min={0} defaultValue={product?.minStock ?? 2} />
      </Field>
      <Field label="Precio de venta *">
        <Input name="price" inputMode="decimal" defaultValue={product?.price ?? ""} required />
      </Field>
      <Field label="Costo por unidad" hint="Para calcular el margen.">
        <Input name="cost" inputMode="decimal" defaultValue={product?.cost ?? ""} />
      </Field>
      {!product && (
        <>
          <Field
            label="Talles o modelos"
            hint="Separados por coma, con stock opcional: «S:3, M:5, L:2». Vacío = producto sin talles."
            className="sm:col-span-2"
          >
            <Input name="variants" placeholder="S:3, M:5, L:2" />
          </Field>
          <Field label="Stock inicial" hint="Sólo si no tiene talles.">
            <Input name="initialStock" type="number" min={0} defaultValue={0} />
          </Field>
        </>
      )}
      <Field label="Descripción" className={product ? "sm:col-span-2" : ""}>
        <Textarea name="description" rows={product ? 2 : 1} defaultValue={product?.description ?? ""} />
      </Field>
      {product && (
        <div className="sm:col-span-2">
          <Checkbox name="active" label="A la venta" defaultChecked={product.active} />
        </div>
      )}
      <div className="space-y-3 sm:col-span-2">
        <Feedback state={state} />
        <SubmitButton pendingLabel="Guardando…">{product ? "Guardar producto" : "Crear producto"}</SubmitButton>
      </div>
    </form>
  );
}

export function AddVariantForm({ productId }: { productId: string }) {
  const [state, action] = useActionState(addVariantAction, idle);
  const ref = useResetOnSuccess(state);
  return (
    <form ref={ref} action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="productId" value={productId} />
      <Field label="Nuevo talle / modelo">
        <Input name="name" required className="w-32" />
      </Field>
      <Field label="Stock">
        <Input name="stock" type="number" min={0} defaultValue={0} className="w-20" />
      </Field>
      <Field label="Precio propio">
        <Input name="price" inputMode="decimal" placeholder="igual" className="w-28" />
      </Field>
      <SubmitButton size="sm" variant="secondary" pendingLabel="…">
        Agregar
      </SubmitButton>
      <div className="w-full">
        <Feedback state={state} />
      </div>
    </form>
  );
}

export type VariantOption = { id: string; label: string; stock: number };

export function StockMoveForm({ variants, defaultCost }: { variants: VariantOption[]; defaultCost?: string }) {
  const [state, action] = useActionState(moveStockAction, idle);
  const [mode, setMode] = useState<"restock" | "count">("restock");
  const ref = useResetOnSuccess(state);
  return (
    <form ref={ref} action={action} className="space-y-3">
      <div className="flex gap-1 rounded-lg bg-ink-950 p-1 text-xs font-semibold">
        {(["restock", "count"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            className={`flex-1 rounded-md px-3 py-1.5 ${mode === m ? "bg-ink-800 text-white" : "text-ink-400"}`}
          >
            {m === "restock" ? "Ingreso de mercadería" : "Ajuste por conteo"}
          </button>
        ))}
      </div>
      <input type="hidden" name="mode" value={mode} />
      <Field label="Producto">
        <Select name="variantId" required defaultValue="">
          <option value="" disabled>
            Elegí…
          </option>
          {variants.map((v) => (
            <option key={v.id} value={v.id}>
              {v.label} (hay {v.stock})
            </option>
          ))}
        </Select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={mode === "restock" ? "Unidades que entraron" : "Unidades que hay"}>
          <Input name="qty" type="number" min={mode === "restock" ? 1 : 0} required />
        </Field>
        {mode === "restock" && (
          <Field label="Costo por unidad">
            <Input name="unitCost" inputMode="decimal" defaultValue={defaultCost} placeholder="el del producto" />
          </Field>
        )}
      </div>
      {mode === "restock" && (
        <>
          <Checkbox name="asExpense" label="Cargarlo también como gasto (categoría Mercadería)" />
          <Field label="Pagado con">
            <Select name="method" defaultValue="TRANSFER">
              {METHODS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </Select>
          </Field>
        </>
      )}
      <Field label="Nota">
        <Input name="note" placeholder={mode === "restock" ? "Proveedor, factura…" : "Motivo del ajuste"} />
      </Field>
      <Feedback state={state} />
      <SubmitButton size="sm" className="w-full" pendingLabel="Guardando…">
        {mode === "restock" ? "Registrar ingreso" : "Ajustar stock"}
      </SubmitButton>
    </form>
  );
}

// ------------------------------------------------------------ Punto de venta

export type SellableVariant = {
  id: string;
  product: string;
  variant: string | null; // null = sin talles
  category: string | null;
  price: number;
  stock: number;
};

type Line = { variantId: string; qty: number; unitPrice: number };

export function SaleForm({
  variants,
  members,
}: {
  variants: SellableVariant[];
  members: { id: string; label: string }[];
}) {
  const [state, action] = useActionState(createSaleAction, idle);
  const [lines, setLines] = useState<Line[]>([]);
  const [query, setQuery] = useState("");
  const [memberQuery, setMemberQuery] = useState("");
  const [onAccount, setOnAccount] = useState(false);
  const byId = useMemo(() => new Map(variants.map((v) => [v.id, v])), [variants]);

  useEffect(() => {
    if (state.ok) {
      setLines([]);
      setMemberQuery("");
      setOnAccount(false);
    }
  }, [state]);

  const member = members.find((m) => m.label === memberQuery);
  const filtered = variants.filter((v) =>
    `${v.product} ${v.variant ?? ""} ${v.category ?? ""}`.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const total = lines.reduce((acc, l) => acc + l.qty * l.unitPrice, 0);

  const add = (v: SellableVariant) =>
    setLines((ls) => {
      const found = ls.find((l) => l.variantId === v.id);
      if (found) return ls.map((l) => (l.variantId === v.id ? { ...l, qty: Math.min(l.qty + 1, v.stock) } : l));
      return [...ls, { variantId: v.id, qty: 1, unitPrice: v.price }];
    });
  const update = (id: string, patch: Partial<Line>) =>
    setLines((ls) => ls.map((l) => (l.variantId === id ? { ...l, ...patch } : l)).filter((l) => l.qty > 0));

  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <div className="space-y-3 lg:col-span-3">
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar producto o talle…" />
        {variants.length === 0 ? (
          <p className="text-sm text-ink-500">No hay productos con stock. Cargalos en Inventario.</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {filtered.map((v) => {
              const inCart = lines.find((l) => l.variantId === v.id)?.qty ?? 0;
              const left = v.stock - inCart;
              return (
                <button
                  key={v.id}
                  type="button"
                  disabled={left <= 0}
                  onClick={() => add(v)}
                  className="flex items-center justify-between gap-2 rounded-xl bg-ink-950 px-3 py-2.5 text-left ring-1 ring-ink-800 hover:ring-brand-600 disabled:opacity-40"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-white">
                      {v.product}
                      {v.variant && <span className="text-ink-400"> · {v.variant}</span>}
                    </span>
                    <span className="text-xs text-ink-500">quedan {left}</span>
                  </span>
                  <span className="text-sm font-bold text-ink-200">{formatMoney(v.price)}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <form action={action} className="space-y-4 lg:col-span-2">
        <input type="hidden" name="cart" value={JSON.stringify(lines)} />
        <div className="rounded-xl bg-ink-950 ring-1 ring-ink-800">
          {lines.length === 0 ? (
            <p className="p-4 text-sm text-ink-500">Tocá un producto para agregarlo.</p>
          ) : (
            <ul className="divide-y divide-ink-850">
              {lines.map((l) => {
                const v = byId.get(l.variantId)!;
                return (
                  <li key={l.variantId} className="flex items-center gap-2 px-3 py-2">
                    <span className="min-w-0 flex-1 truncate text-sm text-white">
                      {v.product}
                      {v.variant && <span className="text-ink-400"> · {v.variant}</span>}
                    </span>
                    <Input
                      type="number"
                      min={0}
                      max={v.stock}
                      value={l.qty}
                      onChange={(e) => update(l.variantId, { qty: Math.min(Number(e.target.value) || 0, v.stock) })}
                      className="w-16"
                      aria-label="Cantidad"
                    />
                    <Input
                      inputMode="decimal"
                      value={l.unitPrice}
                      onChange={(e) => update(l.variantId, { unitPrice: Number(e.target.value.replace(/\./g, "").replace(",", ".")) || 0 })}
                      className="w-24"
                      aria-label="Precio unitario"
                    />
                    <button
                      type="button"
                      onClick={() => update(l.variantId, { qty: 0 })}
                      className="text-ink-500 hover:text-rose-400"
                      aria-label="Quitar"
                    >
                      ✕
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="flex items-center justify-between border-t border-ink-800 px-4 py-3">
            <span className="text-sm text-ink-400">Total</span>
            <span className="text-xl font-black text-white">{formatMoney(total)}</span>
          </div>
        </div>

        <Field label="Alumno" hint="Opcional. Si no es alumno, dejalo vacío.">
          <Input
            list="sale-members"
            value={memberQuery}
            onChange={(e) => setMemberQuery(e.target.value)}
            placeholder="Buscar por apellido o DNI…"
          />
          <datalist id="sale-members">
            {members.map((m) => (
              <option key={m.id} value={m.label} />
            ))}
          </datalist>
        </Field>
        <input type="hidden" name="memberId" value={member?.id ?? ""} />
        {memberQuery && !member && <p className="-mt-2 text-xs text-amber-400">Elegí un alumno de la lista.</p>}
        {!member && (
          <Field label="Nombre del cliente">
            <Input name="customerName" placeholder="Opcional" />
          </Field>
        )}
        {member && (
          <Checkbox
            name="onAccount"
            label="Dejarlo a cuenta (suma a su deuda, no entra a caja)"
            checked={onAccount}
            onChange={(e) => setOnAccount(e.target.checked)}
          />
        )}
        {!onAccount && (
          <Field label="Medio de pago">
            <Select name="method" defaultValue="CASH">
              {METHODS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Nota">
          <Input name="notes" />
        </Field>
        <Feedback state={state} />
        <SubmitButton className="w-full" pendingLabel="Registrando…" disabled={lines.length === 0}>
          Cobrar {total > 0 ? formatMoney(total) : ""}
        </SubmitButton>
        {lines.length > 0 && (
          <Button type="button" variant="ghost" size="sm" className="w-full" onClick={() => setLines([])}>
            Vaciar carrito
          </Button>
        )}
      </form>
    </div>
  );
}
