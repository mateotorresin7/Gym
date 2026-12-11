import Link from "next/link";

import {
  Badge,
  Card,
  CardHeader,
  DesktopTable,
  EmptyState,
  MobileItem,
  MobileItemTop,
  MobileList,
  MobileMeta,
  Table,
  Td,
  Th,
} from "@/components/ui";
import { MANAGER_ROLES, requireUser } from "@/lib/auth";
import { listDebtors } from "@/lib/debt";
import { getGym } from "@/lib/gym";
import { listPayments } from "@/lib/queries";
import { formatDate, formatMoney, toDateInput } from "@/lib/utils";

export const dynamic = "force-dynamic";

const METHOD_LABEL: Record<string, string> = {
  CASH: "Efectivo",
  TRANSFER: "Transferencia",
  CARD: "Tarjeta",
  MERCADOPAGO: "Mercado Pago",
  OTHER: "Otro",
};

export default async function PagosPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  await requireUser(MANAGER_ROLES);
  const params = await searchParams;

  const now = new Date();
  const defaultFrom = new Date(now.getFullYear(), now.getMonth(), 1);
  const from = params.from ? new Date(`${params.from}T00:00:00`) : defaultFrom;
  const to = params.to ? new Date(`${params.to}T23:59:59`) : undefined;

  const gym = await getGym();
  const [payments, debtors] = await Promise.all([listPayments({ from, to }), listDebtors(gym.id)]);
  const totalDebt = debtors.reduce((acc, d) => acc + d.total, 0);
  const total = payments.reduce((acc, p) => acc + Number(p.amount), 0);

  const byMethod = payments.reduce<Record<string, number>>((acc, p) => {
    acc[p.method] = (acc[p.method] ?? 0) + Number(p.amount);
    return acc;
  }, {});

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-white uppercase">
            Pagos
          </h1>
          <p className="text-sm text-ink-400">
            {payments.length} movimientos desde el {formatDate(from)}
          </p>
        </div>

        <form className="flex w-full flex-wrap items-end gap-2 sm:w-auto">
          <div className="min-w-0 flex-1 sm:flex-none">
            <label className="label">Desde</label>
            <input
              type="date"
              name="from"
              defaultValue={from.toISOString().slice(0, 10)}
              className="input-base"
            />
          </div>
          <div className="min-w-0 flex-1 sm:flex-none">
            <label className="label">Hasta</label>
            <input
              type="date"
              name="to"
              defaultValue={params.to ?? ""}
              className="input-base"
            />
          </div>
          <button
            type="submit"
            className="h-11 shrink-0 rounded-lg bg-ink-800 px-4 text-sm font-semibold text-white hover:bg-ink-700 sm:h-10"
          >
            Filtrar
          </button>
          <a
            href={`/admin/exportar/pagos?from=${toDateInput(from)}${params.to ? `&to=${params.to}` : ""}`}
            className="grid h-11 shrink-0 place-items-center rounded-lg border border-ink-700 px-4 text-sm font-semibold text-ink-200 hover:text-white sm:h-10"
          >
            Exportar Excel
          </a>
        </form>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-5">
        <Card className="col-span-2 p-5 xl:col-span-1">
          <p className="label mb-1">Total cobrado</p>
          <p className="text-2xl font-black text-emerald-400">{formatMoney(total)}</p>
        </Card>
        {Object.entries(METHOD_LABEL).map(([key, label]) => (
          <Card key={key} className="p-4 sm:p-5">
            <p className="label mb-1">{label}</p>
            <p className="text-lg font-bold text-white">
              {formatMoney(byMethod[key] ?? 0)}
            </p>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader
          title="Deudas"
          description={
            debtors.length
              ? `${debtors.length} alumno${debtors.length === 1 ? "" : "s"} con saldo pendiente · total ${formatMoney(totalDebt)}`
              : "Nadie debe nada. Las cuotas cobradas en parte (o sin cobrar) aparecen acá."
          }
        />
        {debtors.length > 0 && (
          <ul className="divide-y divide-ink-850 text-sm">
            {debtors.map((d) => (
              <li key={d.member.id} className="flex items-center justify-between gap-3 px-5 py-3">
                <div className="min-w-0">
                  <Link
                    href={`/admin/socios/${d.member.id}`}
                    className="font-medium text-white hover:text-brand-400"
                  >
                    {d.member.lastName}, {d.member.firstName}
                  </Link>
                  <p className="truncate text-xs text-ink-500">
                    {d.items.map((i) => `${i.label}: debe ${formatMoney(i.due)} de ${formatMoney(i.price)}`).join(" · ")}
                  </p>
                </div>
                <span className="shrink-0 font-bold text-rose-400">{formatMoney(d.total)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <CardHeader title="Detalle" />
        {payments.length === 0 ? (
          <EmptyState title="No hay pagos en el período elegido." />
        ) : (
          <>
            <MobileList>
              {payments.map((p) => (
                <MobileItem key={p.id}>
                  <MobileItemTop>
                    {p.member ? (
                      <Link href={`/admin/socios/${p.memberId}`} className="font-semibold text-white">
                        {p.member.lastName}, {p.member.firstName}
                      </Link>
                    ) : (
                      <span className="font-semibold text-ink-300">Venta de mostrador</span>
                    )}
                    <span className="shrink-0 font-semibold text-white">
                      {formatMoney(p.amount)}
                    </span>
                  </MobileItemTop>
                  <MobileMeta className="text-ink-300">
                    {p.concept ?? p.membership?.plan.name ?? "Pago"}
                  </MobileMeta>
                  <MobileMeta>
                    {formatDate(p.paidAt)} · {METHOD_LABEL[p.method]}
                    {p.createdBy?.name ? ` · ${p.createdBy.name}` : ""}
                  </MobileMeta>
                </MobileItem>
              ))}
            </MobileList>

            <DesktopTable>
              <Table>
                <thead>
                  <tr>
                    <Th>Fecha</Th>
                    <Th>Alumno</Th>
                    <Th>Concepto</Th>
                    <Th>Medio</Th>
                    <Th>Cargado por</Th>
                    <Th className="text-right">Importe</Th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <Td className="text-ink-400">{formatDate(p.paidAt)}</Td>
                      <Td>
                        {p.member ? (
                          <Link
                            href={`/admin/socios/${p.memberId}`}
                            className="font-medium text-white hover:text-brand-400"
                          >
                            {p.member.lastName}, {p.member.firstName}
                          </Link>
                        ) : (
                          <span className="text-ink-300">Venta de mostrador</span>
                        )}
                      </Td>
                      <Td className="text-ink-300">
                        {p.concept ?? p.membership?.plan.name ?? "Pago"}
                      </Td>
                      <Td>
                        <Badge>{METHOD_LABEL[p.method]}</Badge>
                      </Td>
                      <Td className="text-xs text-ink-500">{p.createdBy?.name ?? "—"}</Td>
                      <Td className="text-right font-semibold text-white">
                        {formatMoney(p.amount)}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </DesktopTable>
          </>
        )}
      </Card>
    </div>
  );
}
