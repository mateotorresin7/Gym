"use client";

import { useActionState, useMemo, useState } from "react";

import { bookByDniAction } from "@/lib/actions/bookings";
import { idle } from "@/lib/actions/types";
import { cn, formatLongDate, formatTime } from "@/lib/utils";
import { Alert, Button, Input } from "./ui";
import { SubmitButton } from "./submit-button";

export type PublicSession = {
  id: string;
  classId: string;
  name: string;
  discipline: string;
  color: string;
  room: string | null;
  level: string | null;
  trainer: string | null;
  startsAt: string;
  endsAt: string;
  capacity: number;
  booked: number;
};

export function ScheduleBoard({
  sessions,
  classes,
}: {
  sessions: PublicSession[];
  classes: { id: string; name: string; color: string }[];
}) {
  const [classFilter, setClassFilter] = useState<string>("ALL");
  const [selected, setSelected] = useState<PublicSession | null>(null);

  const days = useMemo(() => {
    const map = new Map<string, PublicSession[]>();
    for (const s of sessions) {
      if (classFilter !== "ALL" && s.classId !== classFilter) continue;
      const key = new Date(s.startsAt).toDateString();
      map.set(key, [...(map.get(key) ?? []), s]);
    }
    return [...map.entries()];
  }, [sessions, classFilter]);

  return (
    <div className="mt-8">
      <div className="flex flex-wrap gap-2">
        <FilterChip
          active={classFilter === "ALL"}
          onClick={() => setClassFilter("ALL")}
          label="Todas"
        />
        {classes.map((c) => (
          <FilterChip
            key={c.id}
            active={classFilter === c.id}
            onClick={() => setClassFilter(c.id)}
            label={c.name}
            color={c.color}
          />
        ))}
      </div>

      {days.length === 0 && (
        <p className="mt-10 text-sm text-ink-400">
          No hay turnos publicados para ese filtro. Consultá en recepción.
        </p>
      )}

      <div className="mt-8 space-y-10">
        {days.map(([day, items]) => (
          <section key={day}>
            <h2 className="mb-3 text-sm font-bold tracking-wide text-ink-300 uppercase">
              {formatLongDate(items[0].startsAt)}
            </h2>
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {items.map((s) => {
                const left = s.capacity - s.booked;
                const full = left <= 0;
                return (
                  <article
                    key={s.id}
                    className="card flex items-center justify-between gap-4 p-4"
                    style={{ borderLeft: `3px solid ${s.color}` }}
                  >
                    <div className="min-w-0">
                      <p className="text-lg font-black text-white">
                        {formatTime(s.startsAt)}
                        <span className="ml-2 text-sm font-semibold text-ink-300">
                          {s.name}
                        </span>
                      </p>
                      <p className="truncate text-xs text-ink-400">
                        {[s.trainer, s.room, s.level].filter(Boolean).join(" · ")}
                      </p>
                      <p
                        className={cn(
                          "mt-1 text-xs font-semibold",
                          full ? "text-rose-400" : "text-emerald-400",
                        )}
                      >
                        {full ? "Sin cupos" : `${left} de ${s.capacity} lugares`}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant={full ? "secondary" : "primary"}
                      disabled={full}
                      onClick={() => setSelected(s)}
                    >
                      {full ? "Completo" : "Reservar"}
                    </Button>
                  </article>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      {selected && (
        <BookingDialog session={selected} onClose={() => setSelected(null)} />
      )}
    </div>
  );
}

function FilterChip({
  active,
  onClick,
  label,
  color,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  color?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors",
        active
          ? "border-brand-500 bg-brand-500/15 text-white"
          : "border-ink-700 text-ink-300 hover:border-ink-500 hover:text-white",
      )}
    >
      {color && (
        <span
          className="mr-2 inline-block size-2 rounded-full align-middle"
          style={{ backgroundColor: color }}
        />
      )}
      {label}
    </button>
  );
}

function BookingDialog({
  session,
  onClose,
}: {
  session: PublicSession;
  onClose: () => void;
}) {
  const [state, action] = useActionState(bookByDniAction, idle);

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-ink-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="card animate-fade-up w-full max-w-md p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="label">Reservar turno</p>
            <h3 className="text-xl font-black text-white uppercase">{session.name}</h3>
            <p className="mt-1 text-sm text-ink-400">
              {formatLongDate(session.startsAt)} · {formatTime(session.startsAt)} h
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-ink-500 hover:text-white"
            aria-label="Cerrar"
          >
            ✕
          </button>
        </div>

        {state.ok ? (
          <div className="mt-6 space-y-4">
            <Alert tone="success">{state.message}</Alert>
            <p className="text-sm text-ink-400">
              Te esperamos 10 minutos antes del horario. Al llegar, registrá tu
              asistencia con el DNI en la recepción.
            </p>
            <Button className="w-full" onClick={onClose}>
              Listo
            </Button>
          </div>
        ) : (
          <form action={action} className="mt-6 space-y-4">
            <input type="hidden" name="sessionId" value={session.id} />
            <div>
              <label className="label">Tu DNI</label>
              <Input
                name="dni"
                inputMode="numeric"
                autoFocus
                placeholder="30123456"
                autoComplete="off"
              />
              <p className="mt-1 text-xs text-ink-500">
                Sin puntos ni espacios. Tenés que estar asociado y con la cuota al día.
              </p>
            </div>
            {state.error && <Alert tone="error">{state.error}</Alert>}
            <div className="flex gap-2">
              <Button type="button" variant="secondary" className="flex-1" onClick={onClose}>
                Cancelar
              </Button>
              <SubmitButton className="flex-1" pendingLabel="Reservando…">
                Confirmar
              </SubmitButton>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
