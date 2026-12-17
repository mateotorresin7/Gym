import Link from "next/link";

import { PaymentsDetail } from "@/components/payments-detail";
import { BarChart, PairBarChart, ShareRow } from "@/components/report-charts";
import { Button, Card, CardHeader, EmptyState, Input, Select } from "@/components/ui";
import { MANAGER_ROLES, requireUser } from "@/lib/auth";
import { PAYMENT_METHOD_LABEL } from "@/lib/expenses";
import { getGym } from "@/lib/gym";
import { REFERRAL_LABEL } from "@/lib/referral";
import {
  COMPARE,
  financeReport,
  membersReport,
  PRESETS,
  RENEWAL_GRACE_DAYS,
  resolvePeriods,
  salesSummary,
  type Period,
  type SalesSummary,
} from "@/lib/reports";
import { cn, formatDate, formatMoney, fullName, toDateInput } from "@/lib/utils";

export const dynamic = "force-dynamic";

const TABS = { ventas: "Ventas e ingresos", alumnos: "Alumnos", finanzas: "Finanzas" } as const;
type Tab = keyof typeof TABS;
type Params = Record<string, string | undefined>;

const ymd = (s: string) => s.split("-").reverse().join("/");
const periodLabel = (p: Period) => (p.from === p.to ? ymd(p.from) : `${ymd(p.from)} al ${ymd(p.to)}`);
const MONTH_NAMES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** "+12 %", "−5 %", "—" (sin base para comparar). */
function delta(a: number, b: number | null | undefined) {
  if (b == null) return null;
  if (b === 0) return a === 0 ? { text: "=", tone: "flat" as const } : { text: "nuevo", tone: "up" as const };
  const pct = ((a - b) / Math.abs(b)) * 100;
  if (Math.abs(pct) < 0.5) return { text: "=", tone: "flat" as const };
  return { text: `${pct > 0 ? "+" : "−"}${Math.abs(pct).toFixed(0)} %`, tone: pct > 0 ? ("up" as const) : ("down" as const) };
}

function Delta({ a, b, inverse = false }: { a: number; b: number | null | undefined; inverse?: boolean }) {
  const d = delta(a, b);
  if (!d) return null;
  const good = d.tone === "flat" ? null : (d.tone === "up") !== inverse;
  return (
    <span className={cn("text-xs font-semibold", good === null ? "text-ink-400" : good ? "text-emerald-300" : "text-rose-300")}>
      {d.tone === "up" ? "▲ " : d.tone === "down" ? "▼ " : ""}
      {d.text}
    </span>
  );
}

function Stat({ label, value, hint, children }: { label: string; value: string; hint?: string; children?: React.ReactNode }) {
  return (
    <Card className="p-4">
      <p className="label mb-1">{label}</p>
      <p className="text-lg font-bold text-white sm:text-xl">{value}</p>
      <div className="flex flex-wrap items-center gap-x-2 text-xs text-ink-500">
        {children}
        {hint && <span>{hint}</span>}
      </div>
    </Card>
  );
}

export default async function InformesPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireUser(MANAGER_ROLES);
  const params = await searchParams;
  const tab: Tab = params.tab && params.tab in TABS ? (params.tab as Tab) : "ventas";
  const gym = await getGym();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-white uppercase">Informes</h1>
        <p className="text-sm text-ink-400">Ventas, alumnos y finanzas de la academia. Pasá el mouse por las barras para ver cada valor.</p>
      </div>

      <nav className="flex gap-1 overflow-x-auto rounded-xl bg-ink-900 p-1 ring-1 ring-ink-800">
        {Object.entries(TABS).map(([key, label]) => (
          <Link
            key={key}
            href={`/admin/informes?tab=${key}`}
            className={cn(
              "rounded-lg px-4 py-2 text-sm font-semibold whitespace-nowrap",
              tab === key ? "bg-ink-700 text-white" : "text-ink-400 hover:text-white",
            )}
          >
            {label}
          </Link>
        ))}
      </nav>

      {tab === "ventas" && <SalesTab gymId={gym.id} params={params} />}
      {tab === "alumnos" && <MembersTab gymId={gym.id} params={params} />}
      {tab === "finanzas" && <FinanceTab gymId={gym.id} params={params} />}
    </div>
  );
}

// ---------------------------------------------------------------- Ventas

async function SalesTab({ gymId, params }: { gymId: string; params: Params }) {
  const { preset, compare, a, b } = resolvePeriods(params);
  const [sa, sb] = await Promise.all([salesSummary(gymId, a), b ? salesSummary(gymId, b) : null]);

  return (
    <div className="space-y-6">
      <form className="flex flex-wrap items-end gap-3 rounded-xl bg-ink-900 p-4 ring-1 ring-ink-800">
        <input type="hidden" name="tab" value="ventas" />
        <label className="text-xs text-ink-400">
          Período
          <Select name="p" defaultValue={preset} className="mt-1 w-44">
            {Object.entries(PRESETS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </label>
        <label className="text-xs text-ink-400">
          Desde <span className="text-ink-600">(personalizado)</span>
          <Input type="date" name="from" defaultValue={a.from} className="mt-1 w-40" />
        </label>
        <label className="text-xs text-ink-400">
          Hasta
          <Input type="date" name="to" defaultValue={a.to} className="mt-1 w-40" />
        </label>
        <label className="text-xs text-ink-400">
          Comparar con
          <Select name="cmp" defaultValue={compare} className="mt-1 w-56">
            {Object.entries(COMPARE).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </label>
        <label className="text-xs text-ink-400">
          Desde <span className="text-ink-600">(otro período)</span>
          <Input type="date" name="from2" defaultValue={b?.from} className="mt-1 w-40" />
        </label>
        <label className="text-xs text-ink-400">
          Hasta
          <Input type="date" name="to2" defaultValue={b?.to} className="mt-1 w-40" />
        </label>
        <Button size="sm">Ver</Button>
      </form>

      <p className="text-sm text-ink-300">
        <strong className="text-white">{periodLabel(a)}</strong>
        {b && (
          <>
            {" "}
            comparado con <strong className="text-white">{periodLabel(b)}</strong>
          </>
        )}
      </p>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat label="Ingresos" value={formatMoney(sa.total)} hint={sb ? `antes ${formatMoney(sb.total)}` : undefined}>
          <Delta a={sa.total} b={sb?.total} />
        </Stat>
        <Stat label="Cobros" value={String(sa.count)} hint={`ticket promedio ${formatMoney(sa.average)}`}>
          <Delta a={sa.count} b={sb?.count} />
        </Stat>
        <Stat label="Cuotas vendidas" value={String(sa.quotas)} hint={sb ? `antes ${sb.quotas}` : undefined}>
          <Delta a={sa.quotas} b={sb?.quotas} />
        </Stat>
        <Stat label="Altas" value={String(sa.newMembers)} hint={sb ? `antes ${sb.newMembers}` : undefined}>
          <Delta a={sa.newMembers} b={sb?.newMembers} />
        </Stat>
      </div>

      <Card>
        <CardHeader title="Ingresos del período" description={sa.days.length > 62 ? "Por mes." : "Por día."} />
        <IncomeChart s={sa} />
      </Card>

      <Card>
        <CardHeader title="Comparación" description={b ? undefined : "Elegí con qué período comparar."} />
        <CompareTable a={sa} b={sb} />
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Por medio de pago" />
          <BreakdownTable
            a={sa.byMethod.map((m) => ({ name: PAYMENT_METHOD_LABEL[m.method], amount: m.amount }))}
            b={sb?.byMethod.map((m) => ({ name: PAYMENT_METHOD_LABEL[m.method], amount: m.amount }))}
          />
        </Card>
        <Card>
          <CardHeader title="Por concepto" description="Cuotas por plan, seguro, ventas de productos, cargos y otros pagos sueltos." />
          <BreakdownTable a={sa.byPlan} b={sb?.byPlan} />
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Detalle de cobros"
          description={`Cada pago del ${periodLabel(a)}.`}
          action={
            <a
              href={`/admin/exportar/pagos?from=${a.from}&to=${a.to}`}
              className="text-xs font-semibold text-brand-400 hover:underline"
            >
              Exportar Excel
            </a>
          }
        />
        <PaymentsDetail
          rows={sa.payments.map((p) => ({
            id: p.id,
            memberId: p.member?.id ?? null,
            name: p.member ? fullName(p.member) : "Venta de mostrador",
            amount: p.amount,
            concept: p.concept ?? p.group,
            group: p.group,
            method: PAYMENT_METHOD_LABEL[p.method],
            date: formatDate(p.paidAt),
            createdBy: p.createdBy?.name ?? null,
          }))}
        />
      </Card>
    </div>
  );
}

function IncomeChart({ s }: { s: SalesSummary }) {
  if (s.total === 0) return <EmptyState title="No hubo cobros en este período." />;
  const today = toDateInput(new Date());
  if (s.days.length > 62) {
    const months = new Map<string, number>();
    for (const d of s.days) months.set(d.date.slice(0, 7), (months.get(d.date.slice(0, 7)) ?? 0) + d.amount);
    return (
      <BarChart
        bars={[...months.entries()].map(([k, v]) => {
          const name = MONTH_NAMES[Number(k.slice(5)) - 1];
          return { label: name.slice(0, 3), value: v, title: `${name} ${k.slice(0, 4)}: ${formatMoney(v)}` };
        })}
      />
    );
  }
  return (
    <BarChart
      bars={s.days.map((d) => ({
        label: d.date.slice(8),
        value: d.amount,
        title: `${ymd(d.date)}: ${formatMoney(d.amount)}`,
        muted: d.date > today,
      }))}
    />
  );
}

function CompareTable({ a, b }: { a: SalesSummary; b: SalesSummary | null }) {
  const rows: [string, (s: SalesSummary) => number, (n: number) => string, boolean?][] = [
    ["Ingresos", (s) => s.total, formatMoney],
    ["Cantidad de cobros", (s) => s.count, String],
    ["Ticket promedio", (s) => s.average, formatMoney],
    ["Cuotas vendidas", (s) => s.quotas, String],
    ["Altas de alumnos", (s) => s.newMembers, String],
    ["Descuentos otorgados", (s) => s.discounts, formatMoney, true],
    ["Cuotas con promoción", (s) => s.promotionUses, String],
  ];
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-ink-500 uppercase">
            <th className="px-5 py-2 font-semibold">Indicador</th>
            <th className="px-3 py-2 text-right font-semibold">Este período</th>
            {b && <th className="px-3 py-2 text-right font-semibold">Comparado</th>}
            {b && <th className="px-5 py-2 text-right font-semibold">Variación</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-800">
          {rows.map(([label, get, fmt, inverse]) => (
            <tr key={label}>
              <td className="px-5 py-2 text-ink-300">{label}</td>
              <td className="px-3 py-2 text-right font-semibold text-white tabular-nums">{fmt(get(a))}</td>
              {b && <td className="px-3 py-2 text-right text-ink-300 tabular-nums">{fmt(get(b))}</td>}
              {b && (
                <td className="px-5 py-2 text-right">
                  <Delta a={get(a)} b={get(b)} inverse={inverse} />
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BreakdownTable({ a, b }: { a: { name: string; amount: number }[]; b?: { name: string; amount: number }[] }) {
  const names = [...new Set([...a.map((x) => x.name), ...(b ?? []).map((x) => x.name)])];
  if (!names.length) return <EmptyState title="Sin cobros." />;
  const total = a.reduce((s, x) => s + x.amount, 0);
  const rows = names
    .map((name) => ({
      name,
      a: a.find((x) => x.name === name)?.amount ?? 0,
      b: b ? (b.find((x) => x.name === name)?.amount ?? 0) : null,
    }))
    .sort((x, y) => y.a - x.a);
  return (
    <table className="w-full text-sm">
      <tbody className="divide-y divide-ink-800">
        {rows.map((r) => (
          <tr key={r.name}>
            <td className="px-5 py-2 text-ink-300">
              {r.name}
              <span className="ml-1.5 text-xs text-ink-500">{total ? `${Math.round((r.a / total) * 100)} %` : ""}</span>
            </td>
            <td className="px-3 py-2 text-right font-semibold text-white tabular-nums">{formatMoney(r.a)}</td>
            {b && (
              <td className="px-5 py-2 text-right">
                <Delta a={r.a} b={r.b} />
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ---------------------------------------------------------------- Alumnos

function yearOf(params: Params) {
  const current = Number(toDateInput(new Date()).slice(0, 4));
  const y = Number(params.anio);
  return { current, year: Number.isInteger(y) && y > 2000 && y <= current ? y : current };
}

function YearForm({ tab, year, current, children }: { tab: Tab; year: number; current: number; children?: React.ReactNode }) {
  return (
    <form className="flex flex-wrap items-end gap-3 rounded-xl bg-ink-900 p-4 ring-1 ring-ink-800">
      <input type="hidden" name="tab" value={tab} />
      <label className="text-xs text-ink-400">
        Año
        <Select name="anio" defaultValue={String(year)} className="mt-1 w-28">
          {Array.from({ length: 5 }, (_, i) => current - i).map((y) => (
            <option key={y}>{y}</option>
          ))}
        </Select>
      </label>
      {children}
      <Button size="sm">Ver</Button>
    </form>
  );
}

async function MembersTab({ gymId, params }: { gymId: string; params: Params }) {
  const { current, year } = yearOf(params);
  const r = await membersReport(gymId, year);
  const past = r.months.filter((m) => !m.future);
  const activeNow = past.at(-1)?.active ?? 0;
  const sourceMax = Math.max(...r.sources.map((s) => s.count), 1);

  return (
    <div className="space-y-6">
      <YearForm tab="alumnos" year={year} current={current} />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat label="Altas" value={String(r.totals.joined)} hint={`en ${year}`} />
        <Stat label="Bajas" value={String(r.totals.leaves)} hint="dadas de baja con motivo" />
        <Stat label="No renovaron" value={String(r.totals.notRenewed)} hint={`${RENEWAL_GRACE_DAYS} días sin cuota nueva`} />
        <Stat
          label={year === current ? "Activos hoy" : "Activos a fin de año"}
          value={String(activeNow)}
          hint="con cuota vigente"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Altas por mes" />
          <BarChart
            bars={r.months.map((m) => ({
              label: m.label,
              value: m.joined,
              title: `${m.label}: ${m.joined} altas`,
              muted: m.future,
            }))}
          />
        </Card>
        <Card>
          <CardHeader title="Alumnos activos" description="Con cuota vigente al cierre de cada mes (el actual, a hoy)." />
          <BarChart
            bars={r.months.map((m) => ({
              label: m.label,
              value: m.active ?? 0,
              title: m.active == null ? `${m.label}: —` : `${m.label}: ${m.active} activos`,
            }))}
          />
        </Card>
      </div>

      <Card>
        <CardHeader title="Mes a mes" />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-right text-xs text-ink-500 uppercase">
                <th className="px-5 py-2 text-left font-semibold">Mes</th>
                <th className="px-3 py-2 font-semibold">Altas</th>
                <th className="px-3 py-2 font-semibold">Bajas</th>
                <th className="px-3 py-2 font-semibold">No renovaron</th>
                <th className="px-5 py-2 font-semibold">Activos</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-800 text-right tabular-nums">
              {past.map((m) => (
                <tr key={m.month}>
                  <td className="px-5 py-2 text-left text-ink-300 capitalize">{MONTH_NAMES[m.month - 1]}</td>
                  <td className="px-3 py-2 text-white">{m.joined}</td>
                  <td className="px-3 py-2 text-white">{m.leaves}</td>
                  <td className="px-3 py-2 text-white">
                    {m.notRenewed}
                    {m.pendingRenewal > 0 && (
                      <span className="ml-1 text-xs text-ink-500" title="Vencieron y todavía están en plazo para renovar">
                        (+{m.pendingRenewal} en plazo)
                      </span>
                    )}
                  </td>
                  <td className="px-5 py-2 font-semibold text-white">{m.active}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader title="Cómo llegaron" description={`Altas de ${year} por canal.`} />
          {r.sources.length === 0 ? (
            <EmptyState title="Sin altas en el año." />
          ) : (
            <ul className="py-2">
              {r.sources.map((s) => (
                <ShareRow
                  key={s.source ?? "none"}
                  label={s.source ? REFERRAL_LABEL[s.source] : "Sin dato"}
                  value={s.count}
                  max={sourceMax}
                  display={`${s.count} · ${Math.round((s.count / r.totals.joined) * 100)} %`}
                />
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title="Quiénes recomendaron" description="Alumnos y equipo que trajeron altas en el año." />
          {r.topMembers.length + r.topStaff.length === 0 ? (
            <EmptyState title="Nadie todavía." />
          ) : (
            <ul className="divide-y divide-ink-800 text-sm">
              {r.topMembers.map((m) => (
                <li key={m.id} className="flex justify-between px-5 py-2">
                  <Link href={`/admin/socios/${m.id}`} className="text-ink-200 hover:underline">
                    {m.name}
                  </Link>
                  <span className="font-semibold text-white">{m.count}</span>
                </li>
              ))}
              {r.topStaff.map((s) => (
                <li key={s.name} className="flex justify-between px-5 py-2">
                  <span className="text-ink-200">
                    {s.name} <span className="text-xs text-ink-500">(equipo)</span>
                  </span>
                  <span className="font-semibold text-white">{s.count}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title="Motivos de baja" />
          {r.reasons.length === 0 ? (
            <EmptyState title="Sin bajas registradas en el año." />
          ) : (
            <ul className="py-2">
              {r.reasons.map((x) => (
                <ShareRow key={x.reason} label={x.reason} value={x.count} max={r.reasons[0].count} display={String(x.count)} />
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Finanzas

async function FinanceTab({ gymId, params }: { gymId: string; params: Params }) {
  const { current, year } = yearOf(params);
  const r = await financeReport(gymId, year);
  const today = toDateInput(new Date());
  const thisMonth = today.slice(0, 7);
  const defaultMonth = year === current ? Number(thisMonth.slice(5)) : 12;
  const monthNum = Math.min(Math.max(Number(params.mes) || defaultMonth, 1), 12);
  const period = `${year}-${String(monthNum).padStart(2, "0")}`;
  const prevPeriod = monthNum === 1 ? `${year - 1}-12` : `${year}-${String(monthNum - 1).padStart(2, "0")}`;
  const lyPeriod = `${year - 1}-${String(monthNum).padStart(2, "0")}`;
  const sel = r.month(period);
  const prev = r.month(prevPeriod);
  const ly = r.month(lyPeriod);
  const cats = r.categoriesOf(period);
  const yearCatMax = r.yearCategories[0]?.amount ?? 0;
  const prevCats = r.categoriesOf(prevPeriod);

  return (
    <div className="space-y-6">
      <YearForm tab="finanzas" year={year} current={current}>
        <label className="text-xs text-ink-400">
          Mes para comparar
          <Select name="mes" defaultValue={String(monthNum)} className="mt-1 w-40 capitalize">
            {MONTH_NAMES.map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </Select>
        </label>
      </YearForm>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
        <Stat label={`Ingresos ${year}`} value={formatMoney(r.total.income)} hint={`${year - 1}: ${formatMoney(r.totalLastYear.income)}`}>
          <Delta a={r.total.income} b={r.totalLastYear.income} />
        </Stat>
        <Stat label={`Gastos ${year}`} value={formatMoney(r.total.expenses)} hint={`${year - 1}: ${formatMoney(r.totalLastYear.expenses)}`}>
          <Delta a={r.total.expenses} b={r.totalLastYear.expenses} inverse />
        </Stat>
        <Stat label="Resultado neto" value={formatMoney(r.total.net)} hint="ingresos − gastos">
          <Delta a={r.total.net} b={r.totalLastYear.net} />
        </Stat>
      </div>

      <Card>
        <CardHeader title={`Ingresos y gastos ${year}`} description="Gastos por la fecha del gasto, pagados o pendientes (igual que en Gastos)." />
        <PairBarChart
          labels={["Ingresos", "Gastos"]}
          pairs={r.months.map((m) => ({
            label: m.label,
            a: m.income,
            b: m.expenses,
            muted: m.period > thisMonth,
            title: `${m.label}: ingresos ${formatMoney(m.income)} · gastos ${formatMoney(m.expenses)} · neto ${formatMoney(m.net)}`,
          }))}
        />
        <div className="overflow-x-auto border-t border-ink-800">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-right text-xs text-ink-500 uppercase">
                <th className="px-5 py-2 text-left font-semibold">Mes</th>
                <th className="px-3 py-2 font-semibold">Ingresos</th>
                <th className="px-3 py-2 font-semibold">Gastos</th>
                <th className="px-5 py-2 font-semibold">Neto</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-800 text-right tabular-nums">
              {r.months
                .filter((m) => m.period <= thisMonth)
                .map((m) => (
                  <tr key={m.period}>
                    <td className="px-5 py-2 text-left text-ink-300 capitalize">{MONTH_NAMES[Number(m.period.slice(5)) - 1]}</td>
                    <td className="px-3 py-2 text-white">{formatMoney(m.income)}</td>
                    <td className="px-3 py-2 text-white">{formatMoney(m.expenses)}</td>
                    <td className={cn("px-5 py-2 font-semibold", m.net >= 0 ? "text-emerald-300" : "text-rose-300")}>
                      {formatMoney(m.net)}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <CardHeader
          title={`Comparación de ${MONTH_NAMES[monthNum - 1]} ${year}`}
          description="Contra el mes anterior y contra el mismo mes del año pasado."
        />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-right text-xs text-ink-500 uppercase">
                <th className="px-5 py-2 text-left font-semibold" />
                <th className="px-3 py-2 font-semibold capitalize">{MONTH_NAMES[monthNum - 1]}</th>
                <th className="px-3 py-2 font-semibold">Mes anterior</th>
                <th className="px-3 py-2 font-semibold">Var.</th>
                <th className="px-3 py-2 font-semibold">Año anterior</th>
                <th className="px-5 py-2 font-semibold">Var.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-800 text-right tabular-nums">
              {(
                [
                  ["Ingresos", "income", false],
                  ["Gastos", "expenses", true],
                  ["Resultado neto", "net", false],
                ] as const
              ).map(([label, k, inverse]) => (
                <tr key={k}>
                  <td className="px-5 py-2 text-left text-ink-300">{label}</td>
                  <td className="px-3 py-2 font-semibold text-white">{formatMoney(sel[k])}</td>
                  <td className="px-3 py-2 text-ink-300">{formatMoney(prev[k])}</td>
                  <td className="px-3 py-2">
                    <Delta a={sel[k]} b={prev[k]} inverse={inverse} />
                  </td>
                  <td className="px-3 py-2 text-ink-300">{formatMoney(ly[k])}</td>
                  <td className="px-5 py-2">
                    <Delta a={sel[k]} b={ly[k]} inverse={inverse} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title={`Gastos por categoría — ${year}`} />
          {r.yearCategories.length === 0 ? (
            <EmptyState title="Sin gastos en el año." />
          ) : (
            <ul className="py-2">
              {r.yearCategories.map((c) => (
                <ShareRow
                  key={c.name}
                  label={c.name}
                  value={c.amount}
                  max={yearCatMax}
                  display={`${formatMoney(c.amount)} · ${Math.round((c.amount / r.total.expenses) * 100)} %`}
                />
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title={`Gastos por categoría — ${MONTH_NAMES[monthNum - 1]}`} description="Con la variación contra el mes anterior." />
          {cats.length === 0 ? (
            <EmptyState title="Sin gastos en el mes." />
          ) : (
            <table className="w-full text-sm">
              <tbody className="divide-y divide-ink-800">
                {cats.map((c) => (
                  <tr key={c.name}>
                    <td className="px-5 py-2 text-ink-300">{c.name}</td>
                    <td className="px-3 py-2 text-right font-semibold text-white tabular-nums">{formatMoney(c.amount)}</td>
                    <td className="px-5 py-2 text-right">
                      <Delta a={c.amount} b={prevCats.find((p) => p.name === c.name)?.amount ?? 0} inverse />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </div>
  );
}
