"use client";

import Link from "next/link";
import { useState } from "react";

import { formatMoney } from "@/lib/utils";
import { EmptyState, Input, Select } from "./ui";

export type PaymentRow = {
  id: string;
  memberId: string | null;
  name: string;
  amount: number;
  concept: string;
  /** Grupo de "Por concepto". */
  group: string;
  method: string;
  date: string;
  createdBy: string | null;
};

const PAGE = 50;
/** Sin tildes ni mayúsculas, para buscar. */
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const options = (values: string[]) => [...new Set(values)].sort((a, b) => a.localeCompare(b, "es"));

/** Cada cobro del período, con búsqueda y filtros al instante. */
export function PaymentsDetail({ rows }: { rows: PaymentRow[] }) {
  const [q, setQ] = useState("");
  const [group, setGroup] = useState("");
  const [method, setMethod] = useState("");
  const [limit, setLimit] = useState(PAGE);
  if (!rows.length) return <EmptyState title="No hubo cobros en este período." />;

  const words = plain(q).split(/\s+/).filter(Boolean);
  const found = rows.filter(
    (r) =>
      (!group || r.group === group) &&
      (!method || r.method === method) &&
      words.every((w) => plain(`${r.name} ${r.concept}`).includes(w)),
  );
  const total = found.reduce((acc, r) => acc + r.amount, 0);

  return (
    <div>
      <div className="grid gap-3 px-5 py-4 sm:grid-cols-3">
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar alumno o concepto…"
          aria-label="Buscar"
        />
        <Select value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Concepto">
          <option value="">Todos los conceptos</option>
          {options(rows.map((r) => r.group)).map((g) => (
            <option key={g}>{g}</option>
          ))}
        </Select>
        <Select value={method} onChange={(e) => setMethod(e.target.value)} aria-label="Medio de pago">
          <option value="">Todos los medios de pago</option>
          {options(rows.map((r) => r.method)).map((m) => (
            <option key={m}>{m}</option>
          ))}
        </Select>
      </div>
      <p className="px-5 pb-3 text-sm text-ink-300">
        {found.length} cobro{found.length === 1 ? "" : "s"} ·{" "}
        <strong className="text-white">{formatMoney(total)}</strong>
      </p>
      {found.length === 0 ? (
        <EmptyState title="Ningún cobro coincide con la búsqueda." />
      ) : (
        <div className="overflow-x-auto border-t border-ink-800">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-ink-500 uppercase">
                <th className="px-5 py-2 font-semibold">Fecha</th>
                <th className="px-3 py-2 font-semibold">Alumno</th>
                <th className="px-3 py-2 font-semibold">Concepto</th>
                <th className="px-3 py-2 font-semibold">Medio</th>
                <th className="px-3 py-2 text-right font-semibold">Importe</th>
                <th className="px-5 py-2 font-semibold">Cargó</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-800">
              {found.slice(0, limit).map((r) => (
                <tr key={r.id}>
                  <td className="px-5 py-2 whitespace-nowrap text-ink-400">{r.date}</td>
                  <td className="px-3 py-2">
                    {r.memberId ? (
                      <Link
                        href={`/admin/socios/${r.memberId}`}
                        className="font-medium text-white hover:text-brand-400"
                      >
                        {r.name}
                      </Link>
                    ) : (
                      <span className="text-ink-300">{r.name}</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-ink-300">{r.concept}</td>
                  <td className="px-3 py-2 whitespace-nowrap text-ink-300">{r.method}</td>
                  <td className="px-3 py-2 text-right font-semibold whitespace-nowrap text-white tabular-nums">
                    {formatMoney(r.amount)}
                  </td>
                  <td className="px-5 py-2 text-xs text-ink-500">{r.createdBy ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {found.length > limit && (
        <button
          type="button"
          onClick={() => setLimit((l) => l + PAGE)}
          className="w-full border-t border-ink-800 py-3 text-sm font-semibold text-brand-400 hover:text-brand-300"
        >
          Ver más ({found.length - limit})
        </button>
      )}
    </div>
  );
}
