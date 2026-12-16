import Link from "next/link";

import { SaleForm } from "@/components/inventory-forms";
import { Badge, Card, CardHeader, DesktopTable, EmptyState, Table, Td, Th } from "@/components/ui";
import { cancelSaleAction } from "@/lib/actions/inventory";
import { MANAGER_ROLES, requireUser } from "@/lib/auth";
import { PAYMENT_METHOD_LABEL } from "@/lib/expenses";
import { getGym } from "@/lib/gym";
import { DEFAULT_VARIANT, listProducts, salesOfPeriod, variantPrice } from "@/lib/inventory";
import { prisma } from "@/lib/prisma";
import { periodBounds, shiftPeriod, validPeriod } from "@/lib/teachers";
import { dniText, formatDateTime, formatMoney } from "@/lib/utils";

export const dynamic = "force-dynamic";

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const monthLabel = (p: string) => `${MONTHS[Number(p.slice(5)) - 1]} ${p.slice(0, 4)}`;

export default async function VentasPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const period = validPeriod((await searchParams).mes);
  const [products, members, report] = await Promise.all([
    listProducts(false),
    prisma.member.findMany({
      where: { gymId: gym.id },
      select: { id: true, firstName: true, lastName: true, dni: true },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    }),
    salesOfPeriod(gym.id, periodBounds(period)),
  ]);

  const sellable = products.flatMap((p) =>
    p.variants
      .filter((v) => v.active && v.stock > 0)
      .map((v) => ({
        id: v.id,
        product: p.name,
        variant: v.name === DEFAULT_VARIANT ? null : v.name,
        category: p.category,
        price: variantPrice(p, v),
        stock: v.stock,
      })),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-white uppercase">Ventas</h1>
          <p className="text-sm text-ink-400">
            Mostrador: cada venta descuenta stock y entra a la caja (o a la cuenta del alumno si queda a cuenta).
          </p>
        </div>
        <Link href="/admin/inventario" className="text-sm font-semibold text-brand-400 hover:text-brand-300">
          Inventario →
        </Link>
      </div>

      <Card>
        <CardHeader title="Nueva venta" />
        <div className="p-5">
          <SaleForm
            variants={sellable}
            members={members.map((m) => ({ id: m.id, label: `${m.lastName}, ${m.firstName} — ${dniText(m.dni)}` }))}
          />
        </div>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-black tracking-tight text-white uppercase">Ventas de {monthLabel(period)}</h2>
        <div className="flex gap-2 text-sm">
          <Link href={`/admin/ventas?mes=${shiftPeriod(period, -1)}`} className="text-ink-400 hover:text-white">
            ← Anterior
          </Link>
          <Link href={`/admin/ventas?mes=${shiftPeriod(period, 1)}`} className="text-ink-400 hover:text-white">
            Siguiente →
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat label="Vendido" value={formatMoney(report.total)} hint={`${report.sales.length} ventas · ${report.units} unidades`} />
        <Stat label="Costo de lo vendido" value={formatMoney(report.cost)} />
        <Stat
          label="Ganancia bruta"
          value={formatMoney(report.margin)}
          hint={report.total ? `${Math.round((report.margin / report.total) * 100)} % de margen` : undefined}
        />
        <Stat label="A cuenta de alumnos" value={formatMoney(report.onAccount)} hint="se cobra con la deuda" />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          {report.sales.length === 0 ? (
            <EmptyState title="Sin ventas este mes." />
          ) : (
            <DesktopTable className="block">
              <Table>
                <thead>
                  <tr>
                    <Th>Fecha</Th>
                    <Th>Productos</Th>
                    <Th>Cliente</Th>
                    <Th className="text-right">Total</Th>
                    <Th />
                  </tr>
                </thead>
                <tbody>
                  {report.sales.map((s) => (
                    <tr key={s.id}>
                      <Td className="text-ink-400">
                        {formatDateTime(s.createdAt)}
                        <span className="block text-xs text-ink-600">{s.createdBy?.name}</span>
                      </Td>
                      <Td className="text-ink-200">
                        {s.items
                          .map((i) => `${i.qty}× ${i.productName}${i.variantName !== DEFAULT_VARIANT ? ` ${i.variantName}` : ""}`)
                          .join(", ")}
                      </Td>
                      <Td>
                        {s.member ? (
                          <Link href={`/admin/socios/${s.member.id}`} className="text-white hover:text-brand-400">
                            {s.member.lastName}, {s.member.firstName}
                          </Link>
                        ) : (
                          <span className="text-ink-400">{s.customerName ?? "Mostrador"}</span>
                        )}
                      </Td>
                      <Td className="text-right">
                        <span className="font-bold text-white">{formatMoney(s.total)}</span>
                        <span className="block">
                          {s.chargeId ? (
                            <Badge className="bg-amber-500/15 text-amber-300 ring-amber-500/30">A cuenta</Badge>
                          ) : (
                            <span className="text-xs text-ink-500">{s.method ? PAYMENT_METHOD_LABEL[s.method] : ""}</span>
                          )}
                        </span>
                      </Td>
                      <Td className="text-right">
                        <form action={cancelSaleAction}>
                          <input type="hidden" name="id" value={s.id} />
                          <button className="text-xs text-ink-500 hover:text-rose-400" title="Devuelve el stock y borra el cobro">
                            Anular
                          </button>
                        </form>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </DesktopTable>
          )}
        </Card>

        <Card className="h-fit">
          <CardHeader title="Más vendidos del mes" />
          {report.top.length === 0 ? (
            <p className="p-5 text-xs text-ink-500">—</p>
          ) : (
            <ul className="divide-y divide-ink-850 text-sm">
              {report.top.map((t) => (
                <li key={t.name} className="flex justify-between gap-2 px-5 py-2.5">
                  <span className="text-ink-200">
                    {t.name} <span className="text-ink-500">· {t.qty} u.</span>
                  </span>
                  <span className="font-semibold text-white">{formatMoney(t.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="p-4 sm:p-5">
      <p className="label">{label}</p>
      <p className="mt-2 text-2xl font-black text-white">{value}</p>
      {hint && <p className="mt-1 text-xs text-ink-500">{hint}</p>}
    </Card>
  );
}
