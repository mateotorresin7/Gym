"use client";

import { useActionState, useState } from "react";

import { sendQrCardAction } from "@/lib/actions/members";
import {
  cancelPaymentLinkAction,
  createPaymentLinkAction,
  emailPaymentLinkAction,
} from "@/lib/actions/payment-links";
import { idle } from "@/lib/actions/types";
import { SubmitButton } from "./submit-button";
import { Alert, Badge, Button, Select } from "./ui";

export type LinkView = {
  id: string;
  title: string;
  amount: string;
  url: string;
  whatsappUrl: string;
  status: "PENDING" | "PAID" | "CANCELLED";
  expired: boolean;
  dateLabel: string;
  note: string | null;
};

type DebtView = { membershipId: string; label: string; due: string };

function Feedback({ state }: { state: { error?: string; ok?: boolean; message?: string } }) {
  return (
    <>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.ok && state.message && <Alert tone="success">{state.message}</Alert>}
    </>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      size="sm"
      variant="secondary"
      onClick={async () => {
        await navigator.clipboard.writeText(text).catch(() => null);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? "¡Copiado!" : "Copiar link"}
    </Button>
  );
}

function EmailLinkButton({ id }: { id: string }) {
  const [state, action] = useActionState(emailPaymentLinkAction, idle);
  return (
    <form action={action} className="contents">
      <input type="hidden" name="id" value={id} />
      <SubmitButton size="sm" variant="secondary" pendingLabel="Enviando…">
        Mandar por mail
      </SubmitButton>
      {(state.error || state.message) && (
        <div className="w-full">
          <Feedback state={state} />
        </div>
      )}
    </form>
  );
}

const STATUS: Record<LinkView["status"], { label: string; className: string }> = {
  PENDING: { label: "Pendiente", className: "bg-amber-500/15 text-amber-300 ring-amber-500/30" },
  PAID: { label: "Pagado", className: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30" },
  CANCELLED: { label: "Anulado", className: "" },
};

export function PaymentLinksPanel({
  memberId,
  links,
  debts,
  renewal,
  testMode,
}: {
  memberId: string;
  links: LinkView[];
  debts: DebtView[];
  renewal: { label: string; amount: string } | { error: string };
  testMode: boolean;
}) {
  const [state, action] = useActionState(createPaymentLinkAction, idle);

  return (
    <div className="space-y-4 p-5">
      {testMode && (
        <p className="rounded-lg bg-ink-850 px-3 py-2 text-xs text-ink-400">
          Modo prueba: Mercado Pago no está configurado. Los links funcionan y permiten simular el pago.
        </p>
      )}

      <div className="space-y-2">
        {"error" in renewal ? (
          <p className="text-xs text-ink-500">{renewal.error}</p>
        ) : (
          <form action={action}>
            <input type="hidden" name="memberId" value={memberId} />
            <input type="hidden" name="kind" value="RENEWAL" />
            <SubmitButton size="sm" className="w-full" pendingLabel="Creando…">
              Link para renovar: {renewal.label} · {renewal.amount}
            </SubmitButton>
          </form>
        )}

        {debts.length > 0 && (
          <form action={action} className="flex gap-2">
            <input type="hidden" name="memberId" value={memberId} />
            <input type="hidden" name="kind" value="DEBT" />
            <Select name="membershipId" className="min-w-0 flex-1" defaultValue={debts[0].membershipId}>
              {debts.map((d) => (
                <option key={d.membershipId} value={d.membershipId}>
                  Deuda {d.label} — {d.due}
                </option>
              ))}
            </Select>
            <SubmitButton size="sm" variant="secondary" pendingLabel="Creando…">
              Link por la deuda
            </SubmitButton>
          </form>
        )}
        <Feedback state={state} />
      </div>

      {links.length > 0 && (
        <ul className="divide-y divide-ink-850 rounded-xl ring-1 ring-ink-800">
          {links.map((l) => {
            const status = l.status === "PENDING" && l.expired
              ? { label: "Vencido", className: "" }
              : STATUS[l.status];
            return (
              <li key={l.id} className="space-y-2 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white">{l.title}</p>
                    <p className="text-xs text-ink-500">
                      {l.amount} · {l.dateLabel}
                    </p>
                    {l.note && <p className="mt-1 text-xs text-amber-300">{l.note}</p>}
                  </div>
                  <Badge className={status.className}>{status.label}</Badge>
                </div>
                {l.status === "PENDING" && !l.expired && (
                  <div className="flex flex-wrap gap-2">
                    <CopyButton text={l.url} />
                    <a
                      href={l.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center rounded-lg bg-[#25d366] px-3 py-1.5 text-xs font-semibold text-black hover:brightness-110"
                    >
                      WhatsApp
                    </a>
                    <EmailLinkButton id={l.id} />
                    <a
                      href={l.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center px-2 text-xs text-ink-400 hover:text-white"
                    >
                      Ver
                    </a>
                    <form action={cancelPaymentLinkAction} className="ml-auto">
                      <input type="hidden" name="id" value={l.id} />
                      <button className="px-2 py-1.5 text-xs text-ink-500 hover:text-rose-400">anular</button>
                    </form>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function SendQrButton({ memberId, hasEmail }: { memberId: string; hasEmail: boolean }) {
  const [state, action] = useActionState(sendQrCardAction, idle);
  return (
    <form action={action} className="w-full space-y-2">
      <input type="hidden" name="memberId" value={memberId} />
      <SubmitButton
        size="sm"
        variant="secondary"
        className="w-full"
        pendingLabel="Enviando…"
        disabled={!hasEmail}
      >
        {hasEmail ? "Enviar carnet por mail" : "Sin email para enviar el carnet"}
      </SubmitButton>
      <Feedback state={state} />
    </form>
  );
}
