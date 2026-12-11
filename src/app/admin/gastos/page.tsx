import Link from "next/link";

import {
  CategoryForm,
  CategoryList,
  ExpenseForm,
  RecurringExpenseForm,
} from "@/components/expense-forms";
import {
  Badge,
  Button,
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
import {
  deleteExpenseAction,
  deleteRecurringExpenseAction,
  toggleExpensePaidAction,
} from "@/lib/actions/expenses";
import { MANAGER_ROLES, requireUser } from "@/lib/auth";
import {
  ensureExpenseCategories,
  expensesOfMonth,
  generateRecurringExpenses,
  listRecurringExpenses,
  PAYMENT_METHOD_LABEL,
  upcomingExpenses,
} from "@/lib/expenses";
import { getGym } from "@/lib/gym";
import {
  calendarDaysUntil,
  cn,
  dueLabel,
  formatDate,
  formatMoney,
  formatMonth,
  parsePeriod,
  periodOf,
  toDateInput,
} from "@/lib/utils";

export const dynamic = "force-dynamic";

function shiftPeriod(period: string, months: number) {
  const { start } = parsePeriod(period)!;
  return periodOf(new Date(start.getFullYear(), start.getMonth() + months, 1));
}

export default async function GastosPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string }>;
}) {
  await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const params = await searchParams;

  const current = periodOf(new Date());
  const period = parsePeriod(params.mes) ? params.mes! : current;

  await ensureExpenseCategories(gym.id);
  await generateRecurringExpenses(gym.id);

  const [{ expenses, categories, summary }, recurring, upcoming] = await Promise.all([
    expensesOfMonth(period),
    listRecurringExpenses(),
    upcomingExpenses(),
  ]);

  const categoryOptions = categories.filter((c) => c.active).map((c) => ({ id: c.id, name: c.name }));
  const monthStart = parsePeriod(period)!.start;
  const maxCategory = summary.byCategory[0]?.amount ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-white uppercase">Gastos</h1>
          <p className="text-sm text-ink-400 first-letter:uppercase">
            {formatMonth(monthStart)} · {expenses.length} gasto{expenses.length === 1 ? "" : "s"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/admin/gastos?mes=${shiftPeriod(period, -1)}`} className="rounded-lg bg-ink-800 px-3 py-2 text-sm text-ink-200 hover:bg-ink-700">
            ← Anterior
          </Link>
          <form className="flex items-center gap-2">
            <input type="month" name="mes" defaultValue={period} className="input-base w-auto" />
            <Button size="sm" variant="secondary">Ver</Button>
          </form>
          <Link href={`/admin/gastos?mes=${shiftPeriod(period, 1)}`} className="rounded-lg bg-ink-800 px-3 py-2 text-sm text-ink-200 hover:bg-ink-700">
            Siguiente →
          </Link>
          <a
            href={`/admin/exportar/gastos?mes=${period}`}
            className="rounded-lg bg-ink-800 px-3 py-2 text-sm text-ink-200 hover:bg-ink-700"
          >
            Exportar Excel
          </a>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat label="Ingresos del mes" value={formatMoney(summary.income)} hint="cuotas y cobros registrados" />
        <Stat
          label="Gastos del mes"
          value={formatMoney(summary.total)}
          hint={`${formatMoney(summary.paid)} pagados · ${formatMoney(summary.pending)} pendientes`}
        />
        <Stat
          label="Resultado neto"
          value={formatMoney(summary.net)}
          hint="ingresos − gastos"
          tone={summary.net >= 0 ? "good" : "bad"}
        />
        <Stat
          label="Pendientes de pago"
          value={formatMoney(summary.pending)}
          hint={(() => {
            const n = expenses.filter((e) => e.status === "PENDING").length;
            return `${n} gasto${n === 1 ? "" : "s"}`;
          })()}
          tone={summary.pending > 0 ? "warn" : undefined}
        />
      </div>

      {upcoming.length > 0 && (
        <Card className="ring-1 ring-amber-500/30">
          <CardHeader
            title="Vencimientos próximos"
            description="Gastos pendientes vencidos o que vencen en los próximos 7 días."
          />
          <ul className="divide-y divide-ink-850 text-sm">
            {upcoming.map((e) => {
              const days = calendarDaysUntil(e.dueDate!);
              return (
                <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-2.5">
                  <span className="text-ink-200">
                    <span className="font-medium text-white">{e.description}</span>
                    <span className="ml-2 text-xs text-ink-500">{e.category.name}</span>
                  </span>
                  <span className="flex items-center gap-3">
                    <span className={cn("text-xs font-semibold", days < 0 ? "text-rose-400" : "text-amber-400")}>
                      {dueLabel(days)} · {formatDate(e.dueDate!)}
                    </span>
                    <span className="font-semibold text-white">{formatMoney(e.amount)}</span>
                    <PayButton id={e.id} paid={false} />
                  </span>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card>
            <CardHeader title="Gastos del mes" />
            {expenses.length === 0 ? (
              <EmptyState title="No hay gastos cargados en este mes." />
            ) : (
              <>
                <MobileList>
                  {expenses.map((e) => (
                    <MobileItem key={e.id}>
                      <MobileItemTop>
                        <span className="font-semibold text-white">{e.description}</span>
                        <span className="shrink-0 font-semibold text-white">{formatMoney(e.amount)}</span>
                      </MobileItemTop>
                      <MobileMeta>
                        {formatDate(e.date)} · {e.category.name}
                        {e.method ? ` · ${PAYMENT_METHOD_LABEL[e.method]}` : ""}
                        {e.recurringId ? " · recurrente" : ""}
                      </MobileMeta>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <StatusBadge status={e.status} dueDate={e.dueDate} />
                        <ExpenseActions expense={e} categories={categoryOptions} />
                      </div>
                    </MobileItem>
                  ))}
                </MobileList>

                <DesktopTable>
                  <Table>
                    <thead>
                      <tr>
                        <Th>Fecha</Th>
                        <Th>Descripción</Th>
                        <Th>Categoría</Th>
                        <Th>Importe</Th>
                        <Th>Estado</Th>
                        <Th />
                      </tr>
                    </thead>
                    <tbody>
                      {expenses.map((e) => (
                        <tr key={e.id} className="align-top">
                          <Td className="text-ink-400">{formatDate(e.date)}</Td>
                          <Td className="text-white">
                            {e.description}
                            <span className="block text-xs text-ink-500">
                              {[
                                e.method ? PAYMENT_METHOD_LABEL[e.method] : null,
                                e.recurringId ? "recurrente" : null,
                                e.notes,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </span>
                          </Td>
                          <Td className="text-ink-400">{e.category.name}</Td>
                          <Td className="font-semibold">{formatMoney(e.amount)}</Td>
                          <Td>
                            <StatusBadge status={e.status} dueDate={e.dueDate} />
                          </Td>
                          <Td className="text-right">
                            <ExpenseActions expense={e} categories={categoryOptions} />
                          </Td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </DesktopTable>
              </>
            )}
          </Card>

          <Card>
            <CardHeader
              title="Gastos recurrentes"
              description="Se generan solos cada mes como pendientes, para confirmar el importe y marcarlos pagados."
            />
            {recurring.length === 0 ? (
              <EmptyState title="Todavía no hay gastos recurrentes." description="Alquiler, expensas, internet, seguros…" />
            ) : (
              <ul className="divide-y divide-ink-850 text-sm">
                {recurring.map((r) => (
                  <li key={r.id}>
                    <details>
                      <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-3 px-5 py-3 hover:bg-ink-900/50">
                        <span className={r.active ? "text-white" : "text-ink-500 line-through"}>
                          {r.description}
                          <span className="ml-2 text-xs text-ink-500 no-underline">
                            {r.category.name} · vence el día {r.dayOfMonth}
                          </span>
                        </span>
                        <span className="font-semibold text-white">{formatMoney(r.amount)}</span>
                      </summary>
                      <div className="border-t border-ink-800">
                        <RecurringExpenseForm
                          categories={categoryOptions}
                          currentPeriod={current}
                          recurring={{
                            id: r.id,
                            description: r.description,
                            categoryId: r.categoryId,
                            amount: String(r.amount),
                            dayOfMonth: r.dayOfMonth,
                            method: r.method,
                            active: r.active,
                          }}
                        />
                        <form action={deleteRecurringExpenseAction} className="border-t border-ink-800 px-5 py-3">
                          <input type="hidden" name="id" value={r.id} />
                          <Button size="sm" variant="danger">
                            Eliminar recurrente
                          </Button>
                          <span className="ml-3 text-xs text-ink-500">
                            Los meses ya generados quedan cargados.
                          </span>
                        </form>
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            )}
            <details className="border-t border-ink-800">
              <summary className="cursor-pointer px-5 py-3 text-xs font-semibold tracking-wide text-brand-400 uppercase hover:text-brand-300">
                + Nuevo gasto recurrente
              </summary>
              <div className="border-t border-ink-800">
                <RecurringExpenseForm categories={categoryOptions} currentPeriod={current} />
              </div>
            </details>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Registrar gasto" />
            <ExpenseForm
              categories={categoryOptions}
              defaultDate={period === current ? toDateInput(new Date()) : toDateInput(monthStart)}
            />
          </Card>

          <Card>
            <CardHeader title="Por categoría" />
            {summary.byCategory.length === 0 ? (
              <EmptyState title="Sin gastos en el mes." />
            ) : (
              <ul className="space-y-3 p-5 text-sm">
                {summary.byCategory.map((c) => (
                  <li key={c.name}>
                    <div className="flex justify-between gap-3">
                      <span className="text-ink-200">{c.name}</span>
                      <span className="font-semibold text-white">{formatMoney(c.amount)}</span>
                    </div>
                    <div className="mt-1 h-1.5 rounded-full bg-ink-850">
                      <div
                        className="h-full rounded-full bg-brand-600"
                        style={{ width: `${maxCategory ? (c.amount / maxCategory) * 100 : 0}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader
              title="Categorías"
              description="Renombrar cambia también los gastos ya cargados. Una categoría con gastos no se borra: se oculta."
            />
            <CategoryList
              categories={categories.map((c) => ({
                id: c.id,
                name: c.name,
                active: c.active,
                uses: c._count.expenses + c._count.recurring,
              }))}
            />
            <CategoryForm />
          </Card>
        </div>
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "good" | "bad" | "warn";
}) {
  return (
    <Card className="p-4">
      <p className="label mb-1">{label}</p>
      <p
        className={cn(
          "text-lg font-bold sm:text-xl",
          tone === "good" ? "text-emerald-300" : tone === "bad" ? "text-rose-300" : tone === "warn" ? "text-amber-300" : "text-white",
        )}
      >
        {value}
      </p>
      {hint && <p className="text-xs text-ink-500">{hint}</p>}
    </Card>
  );
}

function StatusBadge({ status, dueDate }: { status: "PAID" | "PENDING"; dueDate: Date | null }) {
  if (status === "PAID")
    return <Badge className="bg-emerald-500/15 text-emerald-300 ring-emerald-500/30">Pagado</Badge>;
  const overdue = dueDate && calendarDaysUntil(dueDate) < 0;
  return (
    <Badge
      className={
        overdue
          ? "bg-rose-500/15 text-rose-300 ring-rose-500/30"
          : "bg-amber-500/15 text-amber-300 ring-amber-500/30"
      }
    >
      {overdue ? "Vencido" : "Pendiente"}
      {dueDate ? ` · ${formatDate(dueDate)}` : ""}
    </Badge>
  );
}

function PayButton({ id, paid }: { id: string; paid: boolean }) {
  return (
    <form action={toggleExpensePaidAction}>
      <input type="hidden" name="id" value={id} />
      <Button size="sm" variant={paid ? "ghost" : "secondary"}>
        {paid ? "Marcar pendiente" : "Marcar pagado"}
      </Button>
    </form>
  );
}

type ExpenseRow = Awaited<ReturnType<typeof expensesOfMonth>>["expenses"][number];

function ExpenseActions({
  expense: e,
  categories,
}: {
  expense: ExpenseRow;
  categories: { id: string; name: string }[];
}) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-1.5">
      {e.receipt && (
        <a
          href={`/admin/gastos/${e.id}/comprobante`}
          target="_blank"
          rel="noreferrer"
          className="px-2 py-1 text-xs font-semibold text-brand-400 hover:underline"
        >
          Comprobante
        </a>
      )}
      <PayButton id={e.id} paid={e.status === "PAID"} />
      <details className="relative">
        <summary className="cursor-pointer list-none px-2 py-1 text-xs text-ink-400 hover:text-white">
          Editar
        </summary>
        <div className="absolute right-0 z-20 mt-1 w-[min(92vw,34rem)] rounded-xl border border-ink-700 bg-ink-950 text-left shadow-2xl">
          <ExpenseForm
            categories={categories}
            expense={{
              id: e.id,
              description: e.description,
              categoryId: e.categoryId,
              amount: String(e.amount),
              date: toDateInput(e.date),
              dueDate: e.dueDate ? toDateInput(e.dueDate) : null,
              method: e.method,
              status: e.status,
              notes: e.notes,
              receiptName: e.receipt?.filename ?? null,
            }}
          />
          <form action={deleteExpenseAction} className="border-t border-ink-800 px-5 py-3">
            <input type="hidden" name="id" value={e.id} />
            <Button size="sm" variant="danger">
              Eliminar gasto
            </Button>
          </form>
        </div>
      </details>
    </div>
  );
}
