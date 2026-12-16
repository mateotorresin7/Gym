"use client";

import { useActionState, useState } from "react";

import {
  bookMemberAction,
  cancelBookingAction,
  setBookingStatusAction,
} from "@/lib/actions/bookings";
import { cancelSessionAction } from "@/lib/actions/classes";
import { setSessionTrainerAction } from "@/lib/actions/teachers";
import { idle } from "@/lib/actions/types";
import { dniText, cn, formatTime } from "@/lib/utils";
import { SubmitButton } from "./submit-button";
import { Alert, Badge, Button, Card, Select } from "./ui";

export type BoardBooking = {
  id: string;
  memberId: string;
  memberName: string;
  dni: string | null;
  status: "BOOKED" | "ATTENDED" | "CANCELLED" | "NO_SHOW";
  source: "ONLINE" | "FRONT_DESK";
  statusLabel: string;
};

export type BoardSession = {
  id: string;
  name: string;
  color: string;
  room: string | null;
  trainer: string | null;
  trainerId: string | null;
  /** Interesados con clase de prueba en este turno. */
  trials?: { id: string; name: string; status: string }[];
  startsAt: string;
  endsAt: string;
  capacity: number;
  cancelled: boolean;
  bookings: BoardBooking[];
};

export type MemberOption = { id: string; label: string };

export type TrainerOption = { id: string; name: string };

export function SessionBoard({
  sessions,
  members,
  canManage,
  trainers = [],
}: {
  sessions: BoardSession[];
  members: MemberOption[];
  canManage: boolean;
  trainers?: TrainerOption[];
}) {
  if (sessions.length === 0) {
    return (
      <Card className="px-6 py-14 text-center">
        <p className="text-sm font-semibold text-ink-200">
          No hay turnos programados para este día.
        </p>
        <p className="mt-1 text-sm text-ink-500">
          Generá la grilla desde la sección Clases o creá un turno suelto.
        </p>
      </Card>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
      {sessions.map((s) => (
        <SessionCard key={s.id} session={s} members={members} canManage={canManage} trainers={trainers} />
      ))}
    </div>
  );
}

function SessionCard({
  session,
  members,
  canManage,
  trainers,
}: {
  session: BoardSession;
  members: MemberOption[];
  canManage: boolean;
  trainers: TrainerOption[];
}) {
  const [adding, setAdding] = useState(false);
  const active = session.bookings.filter((b) => b.status !== "CANCELLED");
  const left = session.capacity - active.length;

  return (
    <Card className="flex flex-col" style={{ borderTop: `3px solid ${session.color}` }}>
      <div className="flex items-start justify-between gap-3 border-b border-ink-800 px-5 py-4">
        <div>
          <p className="text-lg font-black text-white">
            {formatTime(session.startsAt)}
            <span className="ml-2 text-sm font-semibold text-ink-300">{session.name}</span>
          </p>
          {canManage && trainers.length > 0 ? (
            // Suplencia: el profesor elegido acá es el que cuenta para su liquidación.
            <form action={setSessionTrainerAction} className="mt-1 flex items-center gap-1.5">
              <input type="hidden" name="sessionId" value={session.id} />
              <select
                name="trainerId"
                defaultValue={session.trainerId ?? ""}
                aria-label="Profesor del turno"
                onChange={(e) => e.currentTarget.form?.requestSubmit()}
                className="rounded-md border-0 bg-ink-850 py-0.5 pr-6 pl-2 text-xs text-ink-300 ring-1 ring-ink-800 focus:ring-brand-600"
              >
                <option value="">Sin profesor</option>
                {trainers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              {session.room && <span className="text-xs text-ink-500">· {session.room}</span>}
            </form>
          ) : (
            <p className="text-xs text-ink-500">
              {[session.trainer, session.room].filter(Boolean).join(" · ") || "—"}
            </p>
          )}
        </div>
        <div className="text-right">
          {session.cancelled ? (
            <Badge className="bg-rose-500/15 text-rose-300 ring-rose-500/30">Cancelada</Badge>
          ) : (
            <Badge
              className={
                left <= 0 ? "bg-amber-500/15 text-amber-300 ring-amber-500/30" : undefined
              }
            >
              {active.length}/{session.capacity}
            </Badge>
          )}
        </div>
      </div>

      <ul className="flex-1 divide-y divide-ink-850">
        {session.trials?.map((t) => (
          <li key={t.id} className="flex items-center justify-between gap-2 bg-violet-500/5 px-5 py-2.5">
            <a href={`/admin/prueba/${t.id}`} className="min-w-0">
              <p className="truncate text-sm font-medium text-white">{t.name}</p>
              <p className="text-[11px] text-violet-300">Clase de prueba</p>
            </a>
            <span className="text-[11px] font-semibold text-ink-500">{t.status}</span>
          </li>
        ))}
        {active.length === 0 && !session.trials?.length && (
          <li className="px-5 py-6 text-center text-sm text-ink-600">
            Nadie anotado todavía.
          </li>
        )}
        {active.map((b) => (
          <li key={b.id} className="flex items-center justify-between gap-2 px-5 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-white">{b.memberName}</p>
              <p className="text-[11px] text-ink-600">
                {dniText(b.dni)} · {b.source === "ONLINE" ? "reserva online" : "recepción"}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <span
                className={cn(
                  "mr-1 text-[11px] font-semibold",
                  b.status === "ATTENDED"
                    ? "text-emerald-400"
                    : b.status === "NO_SHOW"
                      ? "text-rose-400"
                      : "text-ink-500",
                )}
              >
                {b.statusLabel}
              </span>
              <form action={setBookingStatusAction}>
                <input type="hidden" name="id" value={b.id} />
                <input
                  type="hidden"
                  name="status"
                  value={b.status === "ATTENDED" ? "BOOKED" : "ATTENDED"}
                />
                <button
                  className="grid size-9 place-items-center rounded-md text-sm text-ink-500 hover:bg-ink-800 hover:text-emerald-400 sm:size-auto sm:px-1.5 sm:py-0.5"
                  title="Marcar asistencia"
                >
                  ✓
                </button>
              </form>
              <form action={setBookingStatusAction}>
                <input type="hidden" name="id" value={b.id} />
                <input type="hidden" name="status" value="NO_SHOW" />
                <button
                  className="grid size-9 place-items-center rounded-md text-sm text-ink-500 hover:bg-ink-800 hover:text-amber-400 sm:size-auto sm:px-1.5 sm:py-0.5"
                  title="No asistió"
                >
                  ∅
                </button>
              </form>
              <form action={cancelBookingAction}>
                <input type="hidden" name="id" value={b.id} />
                <button
                  className="grid size-9 place-items-center rounded-md text-sm text-ink-600 hover:bg-ink-800 hover:text-rose-400 sm:size-auto sm:px-1.5 sm:py-0.5"
                  title="Quitar de la lista"
                >
                  ✕
                </button>
              </form>
            </div>
          </li>
        ))}
      </ul>

      <div className="border-t border-ink-800 p-4">
        {adding ? (
          <AddBookingForm
            sessionId={session.id}
            members={members}
            onClose={() => setAdding(false)}
          />
        ) : (
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="secondary"
              className="flex-1"
              disabled={session.cancelled || left <= 0}
              onClick={() => setAdding(true)}
            >
              {left <= 0 ? "Sin cupos" : "+ Anotar alumno"}
            </Button>
            {canManage && (
              <form action={cancelSessionAction}>
                <input type="hidden" name="id" value={session.id} />
                <Button size="sm" variant={session.cancelled ? "secondary" : "danger"}>
                  {session.cancelled ? "Reactivar" : "Cancelar clase"}
                </Button>
              </form>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

function AddBookingForm({
  sessionId,
  members,
  onClose,
}: {
  sessionId: string;
  members: MemberOption[];
  onClose: () => void;
}) {
  const [state, action] = useActionState(bookMemberAction, idle);

  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="sessionId" value={sessionId} />
      <Select name="memberId" defaultValue="" autoFocus>
        <option value="">Elegí un alumno…</option>
        {members.map((m) => (
          <option key={m.id} value={m.id}>
            {m.label}
          </option>
        ))}
      </Select>

      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.ok && state.message && <Alert tone="success">{state.message}</Alert>}

      <div className="flex gap-2">
        <Button type="button" size="sm" variant="ghost" className="flex-1" onClick={onClose}>
          Cerrar
        </Button>
        <SubmitButton size="sm" className="flex-1" pendingLabel="Anotando…">
          Anotar
        </SubmitButton>
      </div>
    </form>
  );
}
