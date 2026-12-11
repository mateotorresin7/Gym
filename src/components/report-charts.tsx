import { cn } from "@/lib/utils";

/**
 * Gráficos de barras simples, sin librerías: una serie (magnitud) o dos
 * (ingresos y gastos, con leyenda). Cada barra muestra su valor al pasar el
 * mouse, y los informes acompañan cada gráfico con su tabla.
 */

// Validados contra la superficie oscura (#141418): banda de luminosidad,
// separación para daltonismo y contraste 3:1.
export const SERIES = { income: "#0ea5e9", expenses: "#f43f5e" } as const;

type Bar = { label: string; value: number; title: string; muted?: boolean };

export function BarChart({ bars, height = "h-44", color = SERIES.income }: { bars: Bar[]; height?: string; color?: string }) {
  const max = Math.max(...bars.map((b) => b.value), 1);
  const every = Math.ceil(bars.length / 16); // no más de ~16 etiquetas en el eje
  return (
    <div className={cn("flex items-stretch gap-[2px] px-5 py-5", height)}>
      {bars.map((b, i) => (
        <div key={i} className="group flex min-w-0 flex-1 flex-col items-center gap-1.5" title={b.title}>
          <div className="relative flex w-full flex-1 items-end rounded-t group-hover:bg-white/5">
            <div
              className="w-full rounded-t-[4px] transition-opacity group-hover:opacity-80"
              style={{
                height: b.value > 0 ? `${Math.max((b.value / max) * 100, 2)}%` : "0",
                backgroundColor: color,
                opacity: b.muted ? 0.35 : 1,
              }}
            />
          </div>
          <span className="h-3 text-[10px] leading-3 text-ink-500">{i % every === 0 ? b.label : ""}</span>
        </div>
      ))}
    </div>
  );
}

type Pair = { label: string; a: number; b: number; title: string; muted?: boolean };

export function PairBarChart({
  pairs,
  labels,
}: {
  pairs: Pair[];
  labels: [string, string];
}) {
  const max = Math.max(...pairs.flatMap((p) => [p.a, p.b]), 1);
  const h = (v: number) => (v > 0 ? `${Math.max((v / max) * 100, 2)}%` : "0");
  return (
    <div className="px-5 pt-3 pb-5">
      <Legend items={[{ label: labels[0], color: SERIES.income }, { label: labels[1], color: SERIES.expenses }]} />
      <div className="mt-3 flex h-48 items-stretch gap-1.5">
        {pairs.map((p, i) => (
          <div key={i} className="group flex min-w-0 flex-1 flex-col items-center gap-1.5" title={p.title}>
            <div
              className="flex w-full flex-1 items-end justify-center gap-[2px] rounded-t group-hover:bg-white/5"
              style={{ opacity: p.muted ? 0.35 : 1 }}
            >
              <div className="w-[45%] rounded-t-[4px]" style={{ height: h(p.a), backgroundColor: SERIES.income }} />
              <div className="w-[45%] rounded-t-[4px]" style={{ height: h(p.b), backgroundColor: SERIES.expenses }} />
            </div>
            <span className="text-[10px] text-ink-500">{p.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <div className="flex flex-wrap gap-4 text-xs text-ink-300">
      {items.map((it) => (
        <span key={it.label} className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ backgroundColor: it.color }} />
          {it.label}
        </span>
      ))}
    </div>
  );
}

/** Fila con barra horizontal proporcional (rankings: fuentes, categorías, motivos). */
export function ShareRow({ label, value, max, display }: { label: string; value: number; max: number; display: string }) {
  return (
    <li className="px-5 py-2" title={`${label}: ${display}`}>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="truncate text-ink-200">{label}</span>
        <span className="shrink-0 font-semibold text-white tabular-nums">{display}</span>
      </div>
      <div className="mt-1 h-1.5 rounded-full bg-ink-800">
        <div
          className="h-1.5 rounded-full"
          style={{ width: `${max > 0 ? Math.max((value / max) * 100, 1) : 0}%`, backgroundColor: SERIES.income }}
        />
      </div>
    </li>
  );
}
