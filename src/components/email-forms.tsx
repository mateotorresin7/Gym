"use client";

import { useActionState, useEffect, useMemo, useRef, useState, useTransition } from "react";

import {
  countRecipients,
  runAutomationsAction,
  saveEmailTemplateAction,
  sendPromotionAction,
  sendQrToAllAction,
  sendTestEmailAction,
} from "@/lib/actions/emails";
import { idle } from "@/lib/actions/types";
import { EMAIL_VARS, renderHtml, SAMPLE_VARS, withIntro, type EmailVar } from "@/lib/email-render";
import { SubmitButton } from "./submit-button";
import { Alert, Button, Checkbox, Field, Input, Select, Textarea } from "./ui";

function Feedback({ state }: { state: { error?: string; ok?: boolean; message?: string } }) {
  return (
    <>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.ok && state.message && <Alert tone="success">{state.message}</Alert>}
    </>
  );
}

/** Vista previa con datos de ejemplo, aislada en un iframe sin scripts. */
export function EmailPreview({ subject, body, gymName }: { subject: string; body: string; gymName: string }) {
  const html = useMemo(
    () =>
      renderHtml(body, { ...SAMPLE_VARS, academia: gymName }, { qrSrc: "/qr/ejemplo", gymName }),
    [body, gymName],
  );
  return (
    <div className="overflow-hidden rounded-xl ring-1 ring-ink-800">
      <p className="truncate bg-ink-850 px-3 py-2 text-xs text-ink-300">
        <span className="text-ink-500">Asunto:</span>{" "}
        {subject.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (_m, k: string) =>
          k === "academia" ? gymName : (SAMPLE_VARS[k as EmailVar] ?? ""),
        )}
      </p>
      <iframe title="Vista previa" srcDoc={html} sandbox="allow-same-origin" className="h-[420px] w-full bg-white" />
    </div>
  );
}

type TemplateValues = {
  id: string;
  kind: string;
  name: string;
  subject: string;
  body: string;
  days: number | null;
  enabled: boolean;
};

const AUTOMATION_HINT: Record<string, EmailVar[]> = {
  DUE_REMINDER: ["nombre", "plan", "vencimiento", "dias", "monto", "link_pago"],
  INACTIVITY: ["nombre", "dias_sin_venir", "plan", "vencimiento"],
  WELCOME: ["nombre", "plan", "vencimiento", "qr"],
  PAYMENT_RECEIVED: ["nombre", "monto", "fecha_pago", "medio_pago", "vencimiento", "deuda"],
  QR_CARD: ["nombre", "qr"],
  PAYMENT_LINK: ["nombre", "plan", "monto", "link_pago", "vencimiento"],
  TRIAL_BOOKED: ["nombre", "clase_prueba", "direccion", "whatsapp"],
  TRIAL_FOLLOWUP: ["nombre", "academia", "whatsapp"],
};

export function TemplateForm({
  template,
  newKind,
  gymName,
  userEmail,
}: {
  template?: TemplateValues;
  newKind?: "DUE_REMINDER" | "INACTIVITY";
  gymName: string;
  userEmail: string;
}) {
  const kind = template?.kind ?? newKind ?? "DUE_REMINDER";
  const [state, action] = useActionState(saveEmailTemplateAction, idle);
  const [testState, testAction] = useActionState(sendTestEmailAction, idle);
  const [subject, setSubject] = useState(template?.subject ?? "");
  const [body, setBody] = useState(template?.body ?? "");
  const [preview, setPreview] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const days = template?.days ?? (kind === "INACTIVITY" ? 7 : -3);
  const [when, setWhen] = useState(days < 0 ? "before" : days === 0 ? "on" : "after");

  useEffect(() => {
    if (!template && state.ok) {
      formRef.current?.reset();
      setSubject("");
      setBody("");
    }
  }, [state, template]);

  const insert = (key: EmailVar) => {
    const el = bodyRef.current;
    const token = `{{${key}}}`;
    if (!el) return setBody((b) => b + token);
    const start = el.selectionStart ?? body.length;
    const end = el.selectionEnd ?? body.length;
    const next = body.slice(0, start) + token + body.slice(end);
    setBody(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const suggested = AUTOMATION_HINT[kind] ?? [];

  return (
    <div className="space-y-4 p-5">
      <form ref={formRef} action={action} className="grid gap-4 sm:grid-cols-2">
        {template && <input type="hidden" name="id" value={template.id} />}
        {!template && <input type="hidden" name="kind" value={kind} />}

        <Field label="Nombre interno *">
          <Input name="name" defaultValue={template?.name} placeholder="Aviso 5 días antes" required />
        </Field>

        {kind === "DUE_REMINDER" ? (
          <Field label="Cuándo sale">
            <div className="flex gap-2">
              <Select name="when" value={when} onChange={(e) => setWhen(e.target.value)} className="flex-1">
                <option value="before">Días antes de vencer</option>
                <option value="on">El día que vence</option>
                <option value="after">Días después de vencida</option>
              </Select>
              {when !== "on" && (
                <Input
                  name="days"
                  type="number"
                  min={1}
                  max={60}
                  defaultValue={Math.abs(days) || 3}
                  className="w-20"
                  aria-label="Días"
                />
              )}
            </div>
          </Field>
        ) : kind === "INACTIVITY" ? (
          <Field label="Días sin asistir" hint="Sólo a alumnos con la cuota vigente.">
            <Input name="days" type="number" min={1} max={90} defaultValue={days} />
          </Field>
        ) : kind === "TRIAL_FOLLOWUP" ? (
          <Field label="Días después de la clase" hint="Sólo si vino y todavía no se inscribió.">
            <Input name="days" type="number" min={1} max={30} defaultValue={template?.days ?? 2} />
          </Field>
        ) : (
          <div />
        )}

        <Field label="Asunto *" className="sm:col-span-2">
          <Input name="subject" value={subject} onChange={(e) => setSubject(e.target.value)} required />
        </Field>

        <Field label="Texto *" className="sm:col-span-2" hint="Una línea en blanco separa párrafos.">
          <Textarea
            ref={bodyRef}
            name="body"
            rows={10}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            className="font-mono text-xs leading-relaxed"
            required
          />
        </Field>

        <div className="space-y-1.5 sm:col-span-2">
          <p className="text-xs text-ink-500">Datos automáticos (tocá para insertar):</p>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(EMAIL_VARS) as EmailVar[]).map((key) => (
              <button
                key={key}
                type="button"
                title={EMAIL_VARS[key]}
                onClick={() => insert(key)}
                className={
                  suggested.includes(key)
                    ? "rounded-md bg-brand-600/20 px-2 py-1 font-mono text-[11px] text-brand-300 ring-1 ring-brand-600/40 hover:bg-brand-600/30"
                    : "rounded-md bg-ink-850 px-2 py-1 font-mono text-[11px] text-ink-400 hover:text-white"
                }
              >
                {`{{${key}}}`}
              </button>
            ))}
          </div>
          <p className="text-xs text-ink-600">
            Para mostrar algo sólo si el dato existe: {"{{#link_pago}} … {{/link_pago}}"}. Si no existe:{" "}
            {"{{^link_pago}} … {{/link_pago}}"}.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2">
          <Checkbox name="enabled" label="Activo" defaultChecked={template?.enabled ?? true} />
          <div className="flex gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setPreview((p) => !p)}>
              {preview ? "Ocultar vista previa" : "Vista previa"}
            </Button>
            <SubmitButton size="sm" pendingLabel="Guardando…">
              {template ? "Guardar" : "Crear aviso"}
            </SubmitButton>
          </div>
        </div>
        <div className="sm:col-span-2">
          <Feedback state={state} />
        </div>
      </form>

      {preview && (
        <div className="space-y-3">
          <EmailPreview subject={subject} body={body} gymName={gymName} />
          <form action={testAction} className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="subject" value={subject} />
            <input type="hidden" name="body" value={body} />
            <Field label="Mandar una prueba a" className="min-w-0 flex-1">
              <Input name="to" type="email" defaultValue={userEmail} />
            </Field>
            <SubmitButton size="sm" variant="secondary" pendingLabel="Enviando…">
              Enviar prueba
            </SubmitButton>
          </form>
          <Feedback state={testState} />
        </div>
      )}
    </div>
  );
}

export function RunAutomationsButton() {
  const [state, action] = useActionState(runAutomationsAction, idle);
  return (
    <form action={action} className="space-y-2">
      <SubmitButton size="sm" pendingLabel="Revisando…">
        Revisar y enviar los avisos de hoy
      </SubmitButton>
      <Feedback state={state} />
    </form>
  );
}

/** Carnet QR a todos los que todavía no lo recibieron por correo. */
export function QrToAllForm({
  template,
  gymName,
}: {
  template: { subject: string; body: string };
  gymName: string;
}) {
  const [state, action] = useActionState(sendQrToAllAction, idle);
  const [audience, setAudience] = useState("ALL");
  const [count, setCount] = useState<number | null>(null);
  const [intro, setIntro] = useState(
    "Queremos contarte que, a partir de hoy, {{academia}} cuenta con un nuevo sistema para registrar la asistencia a las clases.",
  );
  const [preview, setPreview] = useState(false);

  useEffect(() => {
    let alive = true;
    setCount(null);
    countRecipients("QR_CARD", audience).then((n) => alive && setCount(n));
    return () => {
      alive = false;
    };
  }, [audience, state]);

  return (
    <form action={action} className="space-y-4 p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Para"
          hint={
            count === null
              ? "Contando…"
              : audience === "RESEND"
                ? `${count} pendiente${count === 1 ? "" : "s"}: cuota al día, sin usar el QR y sin otro envío en las últimas 12 horas.`
                : `${count} alumno${count === 1 ? "" : "s"} con email a quien${count === 1 ? "" : "es"} nunca se le${count === 1 ? "" : "s"} mandó.`
          }
        >
          <Select name="audience" value={audience} onChange={(e) => setAudience(e.target.value)}>
            <option value="ALL">Todos los alumnos (también suspendidos e inactivos)</option>
            <option value="ACTIVE">Sólo con la cuota al día</option>
            <option value="RESEND">Reenviar a quienes todavía no usaron su QR</option>
          </Select>
        </Field>
        <Field label="Mensaje de presentación" hint="Va después del saludo. Se puede dejar vacío.">
          <Textarea name="intro" rows={3} maxLength={1000} value={intro} onChange={(e) => setIntro(e.target.value)} />
        </Field>
      </div>
      {preview && <EmailPreview subject={template.subject} body={withIntro(template.body, intro)} gymName={gymName} />}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Checkbox name="confirm" label={`Confirmo el envío${count ? ` a ${count} alumnos` : ""}`} />
        <div className="flex gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={() => setPreview((p) => !p)}>
            {preview ? "Ocultar vista previa" : "Vista previa"}
          </Button>
          <SubmitButton size="sm" pendingLabel="Preparando…" disabled={count === 0}>
            Enviar carnet QR
          </SubmitButton>
        </div>
      </div>
      <Feedback state={state} />
    </form>
  );
}

export function PromotionForm({
  disciplines,
  gymName,
}: {
  disciplines: { id: string; name: string }[];
  gymName: string;
}) {
  const [state, action] = useActionState(sendPromotionAction, idle);
  const [audience, setAudience] = useState("ALL");
  const [count, setCount] = useState<number | null>(null);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [preview, setPreview] = useState(false);
  const [, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    let alive = true;
    startTransition(async () => {
      const n = await countRecipients("PROMOTION", audience);
      if (alive) setCount(n);
    });
    return () => {
      alive = false;
    };
  }, [audience]);

  useEffect(() => {
    if (state.ok) {
      formRef.current?.reset();
      setSubject("");
      setBody("");
    }
  }, [state]);

  return (
    <form ref={formRef} action={action} className="space-y-4 p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Para" hint={count === null ? "Contando…" : `${count} alumno${count === 1 ? "" : "s"} con email (sin los que se dieron de baja).`}>
          <Select name="audience" value={audience} onChange={(e) => setAudience(e.target.value)}>
            <option value="ALL">Todos los alumnos</option>
            <option value="ACTIVE">Con la cuota al día</option>
            <option value="EXPIRED">Con la cuota vencida (para recuperarlos)</option>
            {disciplines.map((d) => (
              <option key={d.id} value={`DISC:${d.id}`}>
                Que entrenan {d.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Asunto *">
          <Input name="subject" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="¡2x1 en diciembre!" required />
        </Field>
      </div>
      <Field label="Texto *" hint="Podés usar {{nombre}}. Al pie va solo el link para darse de baja.">
        <Textarea name="body" rows={6} value={body} onChange={(e) => setBody(e.target.value)} required />
      </Field>
      {preview && <EmailPreview subject={subject} body={body} gymName={gymName} />}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Checkbox name="confirm" label={`Confirmo el envío${count ? ` a ${count} alumnos` : ""}`} />
        <div className="flex gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={() => setPreview((p) => !p)}>
            {preview ? "Ocultar vista previa" : "Vista previa"}
          </Button>
          <SubmitButton size="sm" pendingLabel="Enviando…">
            Enviar promoción
          </SubmitButton>
        </div>
      </div>
      <Feedback state={state} />
    </form>
  );
}
