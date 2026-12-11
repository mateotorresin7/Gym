import Link from "next/link";

import { AddVariantForm, ProductForm, StockMoveForm } from "@/components/inventory-forms";
import { Badge, Card, CardHeader, EmptyState } from "@/components/ui";
import { toggleVariantAction } from "@/lib/actions/inventory";
import { MANAGER_ROLES, requireUser } from "@/lib/auth";
import { getGym } from "@/lib/gym";
import { DEFAULT_VARIANT, listProducts, lowStock, STOCK_REASON_LABEL, variantPrice } from "@/lib/inventory";
import { prisma } from "@/lib/prisma";
import { cn, formatDateTime, formatMoney, toNumber } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function InventarioPage({ searchParams }: { searchParams: Promise<{ editar?: string }> }) {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const { editar } = await searchParams;
  const [products, movements] = await Promise.all([
    listProducts(),
    prisma.stockMovement.findMany({
      where: { gymId: gym.id },
      include: { variant: { include: { product: { select: { name: true } } } } },
      orderBy: { createdAt: "desc" },
      take: 15,
    }),
  ]);
  const low = lowStock(products);
  const categories = [...new Set(products.map((p) => p.category).filter(Boolean) as string[])];
  const stockValue = products.reduce(
    (acc, p) => acc + toNumber(p.cost) * p.variants.filter((v) => v.active).reduce((a, v) => a + v.stock, 0),
    0,
  );
  const units = products.filter((p) => p.active).reduce((acc, p) => acc + p.variants.reduce((a, v) => a + (v.active ? v.stock : 0), 0), 0);
  const editing = products.find((p) => p.id === editar);
  const variantOptions = products
    .filter((p) => p.active)
    .flatMap((p) =>
      p.variants
        .filter((v) => v.active)
        .map((v) => ({ id: v.id, label: v.name === DEFAULT_VARIANT ? p.name : `${p.name} · ${v.name}`, stock: v.stock })),
    );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-white uppercase">Inventario</h1>
          <p className="text-sm text-ink-400">
            Productos, talles y stock. Cada venta descuenta sola; los ingresos pueden cargarse también como gasto.
          </p>
        </div>
        <Link href="/admin/ventas" className="text-sm font-semibold text-brand-400 hover:text-brand-300">
          Ir a vender →
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat label="Productos a la venta" value={String(products.filter((p) => p.active).length)} />
        <Stat label="Unidades en stock" value={String(units)} />
        <Stat label="Stock valuado al costo" value={formatMoney(stockValue)} />
        <Stat label="Para reponer" value={String(low.length)} tone={low.length ? "warn" : undefined} />
      </div>

      {low.length > 0 && (
        <div className="rounded-xl bg-amber-500/10 px-4 py-3 text-sm text-amber-200 ring-1 ring-amber-500/30">
          <strong>Reponer:</strong>{" "}
          {low
            .map((l) => `${l.product}${l.variant !== DEFAULT_VARIANT ? ` ${l.variant}` : ""} (${l.stock})`)
            .join(" · ")}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          {products.length === 0 ? (
            <Card>
              <EmptyState title="Todavía no hay productos." description="Cargá el primero con el formulario." />
            </Card>
          ) : (
            products.map((p) => {
              const price = toNumber(p.price);
              const cost = p.cost != null ? toNumber(p.cost) : null;
              const margin = cost != null && price > 0 ? Math.round(((price - cost) / price) * 100) : null;
              return (
                <Card key={p.id} className={cn(!p.active && "opacity-60")}>
                  <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4">
                    <div>
                      <p className="font-bold text-white">
                        {p.name} {!p.active && <Badge className="ml-1 bg-ink-800 text-ink-400 ring-ink-700">No se vende</Badge>}
                      </p>
                      <p className="text-xs text-ink-500">
                        {[p.category, `Venta ${formatMoney(price)}`, cost != null ? `costo ${formatMoney(cost)}` : null, margin != null ? `margen ${margin} %` : null]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                    <Link href={`/admin/inventario?editar=${p.id}#editar`} className="text-xs font-semibold text-ink-400 hover:text-white">
                      Editar
                    </Link>
                  </div>
                  <div className="flex flex-wrap gap-2 px-5 py-4">
                    {p.variants.map((v) => (
                      <form key={v.id} action={toggleVariantAction}>
                        <input type="hidden" name="id" value={v.id} />
                        <button
                          title={v.active ? "Tocá para dejar de vender este talle" : "Tocá para volver a venderlo"}
                          className={cn(
                            "rounded-lg px-3 py-1.5 text-left text-xs ring-1",
                            !v.active
                              ? "text-ink-600 line-through ring-ink-800"
                              : v.stock <= p.minStock
                                ? "bg-amber-500/10 text-amber-200 ring-amber-500/40"
                                : "bg-ink-950 text-ink-200 ring-ink-800",
                          )}
                        >
                          <span className="font-semibold">{v.name}</span> · {v.stock} u.
                          {v.price != null && <span className="text-ink-500"> · {formatMoney(variantPrice(p, v))}</span>}
                        </button>
                      </form>
                    ))}
                  </div>
                  <div className="border-t border-ink-800 px-5 py-3">
                    <AddVariantForm productId={p.id} />
                  </div>
                </Card>
              );
            })
          )}
        </div>

        <div className="space-y-6">
          <Card id="editar">
            <CardHeader
              title={editing ? `Editar ${editing.name}` : "Nuevo producto"}
              description={editing ? undefined : "Remeras, guantes, vendas, bebidas…"}
            />
            <ProductForm
              key={editing?.id ?? "new"}
              categories={categories}
              product={
                editing
                  ? {
                      id: editing.id,
                      name: editing.name,
                      category: editing.category,
                      description: editing.description,
                      price: String(toNumber(editing.price)),
                      cost: editing.cost != null ? String(toNumber(editing.cost)) : null,
                      minStock: editing.minStock,
                      active: editing.active,
                    }
                  : undefined
              }
            />
            {editing && (
              <div className="px-5 pb-4">
                <Link href="/admin/inventario" className="text-xs text-ink-400 hover:text-white">
                  Cancelar edición
                </Link>
              </div>
            )}
          </Card>

          {variantOptions.length > 0 && (
            <Card>
              <CardHeader title="Mover stock" />
              <div className="p-5">
                <StockMoveForm variants={variantOptions} />
              </div>
            </Card>
          )}

          <Card>
            <CardHeader title="Últimos movimientos" />
            {movements.length === 0 ? (
              <p className="p-5 text-xs text-ink-500">Sin movimientos todavía.</p>
            ) : (
              <ul className="divide-y divide-ink-850 text-sm">
                {movements.map((m) => (
                  <li key={m.id} className="flex items-start justify-between gap-2 px-5 py-2.5">
                    <span className="min-w-0">
                      <span className="block truncate text-ink-200">
                        {m.variant.product.name}
                        {m.variant.name !== DEFAULT_VARIANT && ` · ${m.variant.name}`}
                      </span>
                      <span className="text-xs text-ink-500">
                        {STOCK_REASON_LABEL[m.reason]} · {formatDateTime(m.createdAt)}
                        {m.note && ` · ${m.note}`}
                        {m.expenseId && " · cargado como gasto"}
                      </span>
                    </span>
                    <span className={cn("font-bold", m.qty > 0 ? "text-emerald-400" : "text-rose-400")}>
                      {m.qty > 0 ? `+${m.qty}` : m.qty}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "warn" }) {
  return (
    <Card className="p-4 sm:p-5">
      <p className="label">{label}</p>
      <p className={cn("mt-2 text-2xl font-black", tone === "warn" ? "text-amber-300" : "text-white")}>{value}</p>
    </Card>
  );
}
