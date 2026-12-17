import Link from "next/link";

import { PromotionForm, QrToAllForm, RunAutomationsButton, TemplateForm } from "@/components/email-forms";
import { Badge, Button, Card, CardHeader, EmptyState } from "@/components/ui";
import { cancelCampaignAction, deleteEmailTemplateAction } from "@/lib/actions/emails";
import { MANAGER_ROLES, requireUser } from "@/lib/auth";
import { listCampaigns, PER_HOUR } from "@/lib/campaigns";
import { EVENT_KINDS, emailMode, emailProvider, ensureEmailTemplates, senderAddress } from "@/lib/email";
import { timingLabel } from "@/lib/email-render";
import { getGym } from "@/lib/gym";
import { mpMode } from "@/lib/mercadopago";
import { prisma } from "@/lib/prisma";
import { listDisciplines } from "@/lib/queries";
import { cn, formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
// Los avisos del día y la primera tanda de un envío salen espaciados.
export const maxDuration = 300;

const EVENT_HINT: Record<string, string> = {
  WELCOME: "Al dar de alta un alumno con email. Lleva el carnet QR.",
  PAYMENT_RECEIVED: "Cada vez que se registra un pago (en recepción o por link).",
  QR_CARD: "Desde la ficha, con «Enviar carnet por mail», o a todos desde acá abajo.",
  PAYMENT_LINK: "Desde la ficha, con «Mandar por mail» en un link de pago.",
  TRIAL_BOOKED: "Al agendar una clase de prueba a un interesado con email.",
  TRIAL_FOLLOWUP: "Solo, unos días después de la clase de prueba, si todavía no se inscribió.",
};

const KIND_LABEL: Record<string, string> = {
  WELCOME: "Bienvenida",
  PAYMENT_RECEIVED: "Pago",
  QR_CARD: "Carnet QR",
  PAYMENT_LINK: "Link de pago",
  DUE_REMINDER: "Vencimiento",
  INACTIVITY: "Inactividad",
  PROMOTION: "Promoción",
  TRIAL_BOOKED: "Clase de prueba",
  TRIAL_FOLLOWUP: "Seguimiento prueba",
  TEST: "Prueba",
};

const STATUS: Record<string, { label: string; className: string }> = {
  QUEUED: { label: "En cola", className: "" },
  SENT: { label: "Enviado", className: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30" },
  SIMULATED: { label: "Modo prueba", className: "bg-sky-500/15 text-sky-300 ring-sky-500/30" },
  FAILED: { label: "Error", className: "bg-rose-500/15 text-rose-300 ring-rose-500/30" },
};

export default async function CorreosPage({
  searchParams,
}: {
  searchParams: Promise<{ log?: string }>;
}) {
  const user = await requireUser(MANAGER_ROLES);
  const gym = await getGym();
  const { log: openLogId } = await searchParams;
  await ensureEmailTemplates(gym.id);

  const [templates, logs, disciplines, campaigns, openLog] = await Promise.all([
    prisma.emailTemplate.findMany({ where: { gymId: gym.id }, orderBy: [{ days: "asc" }, { createdAt: "asc" }] }),
    prisma.emailLog.findMany({
      where: { gymId: gym.id },
      orderBy: { createdAt: "desc" },
      take: 60,
      select: {
        id: true,
        kind: true,
        to: true,
        subject: true,
        status: true,
        error: true,
        createdAt: true,
        member: { select: { id: true, firstName: true, lastName: true } },
      },
    }),
    listDisciplines(true),
    listCampaigns(gym.id),
    openLogId
      ? prisma.emailLog.findFirst({ where: { id: openLogId, gymId: gym.id } })
      : null,
  ]);

  const automations = templates.filter((t) => !EVENT_KINDS.includes(t.kind));
  const events = EVENT_KINDS.map((k) => templates.find((t) => t.kind === k)).filter(
    (t): t is (typeof templates)[number] => Boolean(t),
  );
  const qrTemplate = templates.find((t) => t.kind === "QR_CARD");
  const mode = emailMode();
  const provider = emailProvider();
  const pay = mpMode();
  const toValues = (t: (typeof templates)[number]) => ({
    id: t.id,
    kind: t.kind,
    name: t.name,
    subject: t.subject,
    body: t.body,
    days: t.days,
    enabled: t.enabled,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-white uppercase">Correos</h1>
        <p className="text-sm text-ink-400">
          Avisos automáticos de cuota, correos de bienvenida y pago, promociones y el registro de todo lo enviado.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="label mb-1">Envío de correos</p>
          <p className={cn("font-bold", mode === "live" ? "text-emerald-400" : "text-sky-300")}>
            {mode === "live" ? `Conectado${provider === "gmail" ? " (Gmail)" : provider === "resend" ? " (Resend)" : ""}` : "Modo prueba"}
          </p>
          <p className="text-xs text-ink-500">
            {mode === "live"
              ? `Salen desde ${senderAddress()}.${provider === "gmail" ? " Gmail permite unos 500 correos por día." : ""}`
              : "Se registran acá pero no salen. Falta cargar GMAIL_USER y GMAIL_APP_PASSWORD (o Resend)."}
          </p>
        </Card>
        <Card className="p-4">
          <p className="label mb-1">Mercado Pago</p>
          <p className={cn("font-bold", pay === "live" ? "text-emerald-400" : pay === "simulated" ? "text-sky-300" : "text-ink-400")}>
            {pay === "live" ? "Conectado" : pay === "simulated" ? "Modo prueba" : "Sin configurar"}
          </p>
          <p className="text-xs text-ink-500">
            {pay === "live"
              ? process.env.MP_ACCESS_TOKEN?.startsWith("TEST-")
                ? "Credenciales de prueba de Mercado Pago."
                : "Los avisos incluyen el link de pago."
              : pay === "simulated"
                ? "Falta MP_ACCESS_TOKEN. Mientras tanto, los links permiten simular el pago."
                : "Falta MP_ACCESS_TOKEN. Sin él, los avisos salen sin link de pago."}
          </p>
        </Card>
        <Card className="p-4">
          <p className="label mb-1">Envío diario</p>
          <p className={cn("font-bold", process.env.CRON_SECRET ? "text-emerald-400" : "text-amber-300")}>
            {process.env.CRON_SECRET ? "Programado" : "Manual"}
          </p>
          <p className="text-xs text-ink-500">
            {process.env.CRON_SECRET
              ? "Todos los días a las 9 h se revisan y envían los avisos."
              : "Falta CRON_SECRET: por ahora usá el botón de abajo cada día."}
          </p>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Avisos automáticos"
          description="Cada aviso sale una sola vez por cuota (o por racha sin venir). Si un día no corrió, al siguiente se pone al día."
          action={<RunAutomationsButton />}
        />
        <ul className="divide-y divide-ink-850">
          {automations.map((t) => (
            <li key={t.id}>
              <details className="group">
                <summary className="flex cursor-pointer items-center justify-between gap-3 px-5 py-3">
                  <span className="min-w-0">
                    <span className="block font-medium text-white">{t.name}</span>
                    <span className="text-xs text-ink-500">{timingLabel(t.kind, t.days)}</span>
                  </span>
                  <Badge className={t.enabled ? "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30" : undefined}>
                    {t.enabled ? "Activo" : "Pausado"}
                  </Badge>
                </summary>
                <div className="border-t border-ink-800">
                  <TemplateForm template={toValues(t)} gymName={gym.name} userEmail={user.email} />
                  <form action={deleteEmailTemplateAction} className="px-5 pb-4">
                    <input type="hidden" name="id" value={t.id} />
                    <Button size="sm" variant="danger">Eliminar aviso</Button>
                  </form>
                </div>
              </details>
            </li>
          ))}
        </ul>
        <div className="grid gap-0 border-t border-ink-800 md:grid-cols-2 md:divide-x md:divide-ink-800">
          <details>
            <summary className="cursor-pointer px-5 py-3 text-sm font-semibold text-brand-400">
              + Nuevo aviso de vencimiento
            </summary>
            <TemplateForm newKind="DUE_REMINDER" gymName={gym.name} userEmail={user.email} />
          </details>
          <details>
            <summary className="cursor-pointer px-5 py-3 text-sm font-semibold text-brand-400">
              + Nuevo aviso por días sin venir
            </summary>
            <TemplateForm newKind="INACTIVITY" gymName={gym.name} userEmail={user.email} />
          </details>
        </div>
      </Card>

      <Card>
        <CardHeader title="Correos de evento" description="Salen solos cuando pasa algo. Se pueden pausar pero no borrar." />
        <ul className="divide-y divide-ink-850">
          {events.map((t) => (
            <li key={t.id}>
              <details>
                <summary className="flex cursor-pointer items-center justify-between gap-3 px-5 py-3">
                  <span className="min-w-0">
                    <span className="block font-medium text-white">{t.name}</span>
                    <span className="text-xs text-ink-500">{EVENT_HINT[t.kind]}</span>
                  </span>
                  <Badge className={t.enabled ? "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30" : undefined}>
                    {t.enabled ? "Activo" : "Pausado"}
                  </Badge>
                </summary>
                <div className="border-t border-ink-800">
                  <TemplateForm template={toValues(t)} gymName={gym.name} userEmail={user.email} />
                </div>
              </details>
            </li>
          ))}
        </ul>
      </Card>

      {campaigns.length > 0 && (
        <Card>
          <CardHeader
            title="Envíos en tandas"
            description={
              provider === "resend"
                ? "Salen solos hasta completar la lista."
                : `Salen solos, hasta ${PER_HOUR} correos por hora de 10 a 20 h, para que Gmail no los tome como spam.`
            }
          />
          <ul className="divide-y divide-ink-850 text-sm">
            {campaigns.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 px-5 py-3">
                <div className="min-w-0">
                  <p className="truncate text-ink-200">{c.kind === "QR_CARD" ? "Carnet QR" : c.subject}</p>
                  <p className="text-xs text-ink-500">
                    {formatDateTime(c.createdAt)} · {c.sent} enviado{c.sent === 1 ? "" : "s"}
                    {c.simulated > 0 && ` · ${c.simulated} en modo prueba`}
                    {c.status === "ACTIVE" && ` · falta${c.pending === 1 ? "" : "n"} ${c.pending}`}
                  </p>
                  {c.status === "ACTIVE" && c.lastError && (
                    <p className="text-xs text-rose-400">El último intento falló (se reintenta solo): {c.lastError}</p>
                  )}
                </div>
                {c.status === "ACTIVE" ? (
                  <form action={cancelCampaignAction}>
                    <input type="hidden" name="id" value={c.id} />
                    <Button type="submit" variant="secondary" size="sm">
                      Cancelar
                    </Button>
                  </form>
                ) : (
                  <Badge
                    className={c.status === "DONE" ? "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30" : undefined}
                  >
                    {c.status === "DONE" ? "Terminado" : "Cancelado"}
                  </Badge>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {qrTemplate && (
        <Card>
          <CardHeader
            title="Enviar el carnet QR a todos"
            description="Cada alumno recibe su propio QR. Sale solo, en tandas: lo ponés en marcha una vez y podés cerrar la página."
          />
          <QrToAllForm template={{ subject: qrTemplate.subject, body: qrTemplate.body }} gymName={gym.name} />
        </Card>
      )}

      <Card>
        <CardHeader
          title="Promociones y novedades"
          description="Llegan sólo a quienes no se dieron de baja. Cada correo lleva su link para darse de baja."
        />
        <PromotionForm disciplines={disciplines.map((d) => ({ id: d.id, name: d.name }))} gymName={gym.name} />
      </Card>

      <Card>
        <CardHeader title="Registro de envíos" description="Los últimos 60 correos. Tocá uno para ver cómo salió." />
        {openLog && (
          <div className="space-y-2 border-b border-ink-800 p-5">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm text-ink-300">
                Para <span className="text-white">{openLog.to}</span> · {formatDateTime(openLog.createdAt)}
              </p>
              <Link href="/admin/correos" className="text-xs text-ink-500 hover:text-white">
                Cerrar
              </Link>
            </div>
            {openLog.error && <p className="text-xs text-rose-400">Error: {openLog.error}</p>}
            <p className="text-sm text-white">{openLog.subject}</p>
            <iframe title="Correo enviado" srcDoc={openLog.html} sandbox="allow-same-origin" className="h-[480px] w-full rounded-xl bg-white" />
          </div>
        )}
        {logs.length === 0 ? (
          <EmptyState title="Todavía no se envió ningún correo." />
        ) : (
          <ul className="divide-y divide-ink-850 text-sm">
            {logs.map((l) => (
              <li key={l.id}>
                <Link
                  href={`/admin/correos?log=${l.id}`}
                  scroll={false}
                  className="flex items-center justify-between gap-3 px-5 py-2.5 hover:bg-ink-900"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-ink-200">{l.subject}</span>
                    <span className="block truncate text-xs text-ink-600">
                      {KIND_LABEL[l.kind]} · {l.member ? `${l.member.firstName} ${l.member.lastName}` : l.to} ·{" "}
                      {formatDateTime(l.createdAt)}
                      {l.error ? ` · ${l.error}` : ""}
                    </span>
                  </span>
                  <Badge className={cn("shrink-0", STATUS[l.status].className)}>{STATUS[l.status].label}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
