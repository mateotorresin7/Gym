import Link from "next/link";
import { notFound } from "next/navigation";

import { FollowupButton, LeadForm, ScheduleTrialForm } from "@/components/lead-forms";
import { Badge, Button, buttonClass, Card, CardHeader, Field, Input, Select } from "@/components/ui";
import { deleteLeadAction, loseLeadAction, setLeadStatusAction } from "@/lib/actions/leads";
import { requireUser, STAFF_ROLES } from "@/lib/auth";
import { getGym } from "@/lib/gym";
import {
  LEAD_STATUS_CLASS,
  LEAD_STATUS_LABEL,
  LOST_REASONS,
  toTrialSlots,
  trialLabel,
  upcomingTrialSessions,
} from "@/lib/leads";
import { prisma } from "@/lib/prisma";
import { listDisciplines } from "@/lib/queries";
import { REFERRAL_LABEL } from "@/lib/referral";
import { formatDate, formatDateTime, toDateInput, whatsappUrl } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser(STAFF_ROLES);
  const gym = await getGym();
  const { id } = await params;
  const [lead, sessions, disciplines] = await Promise.all([
    prisma.lead.findFirst({
      where: { id, gymId: gym.id },
      include: {
        discipline: { select: { name: true } },
        trialSession: { select: { startsAt: true, gymClass: { select: { name: true } } } },
        member: { select: { id: true, firstName: true, lastName: true } },
        emails: { orderBy: { createdAt: "desc" }, take: 10, select: { id: true, subject: true, status: true, createdAt: true } },
      },
    }),
    upcomingTrialSessions(gym.id),
    listDisciplines(true),
  ]);
  if (!lead) notFound();

  const slots = toTrialSlots(sessions);
  const open = lead.status !== "CONVERTED";
  const past = lead.trialAt ? lead.trialAt < new Date() : false;
  const wa = lead.phone
    ? whatsappUrl(
        lead.phone,
        lead.trialSession && !past
          ? `Hola ${lead.firstName}! Te confirmamos tu clase de prueba en ${gym.name}: ${trialLabel(lead.trialSession)}. ¡Te esperamos!`
          : `Hola ${lead.firstName}! Te escribimos de ${gym.name} por tu clase de prueba.`,
      )
    : null;

  return (
    <div className="space-y-6">
      <Link href="/admin/prueba" className="text-sm text-ink-400 hover:text-white">
        ← Volver a clases de prueba
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-white uppercase">
            {lead.firstName} {lead.lastName}
          </h1>
          <p className="text-sm text-ink-400">
            {[lead.phone, lead.email, lead.discipline?.name].filter(Boolean).join(" · ") || "Sin contacto"}
          </p>
          <p className="text-xs text-ink-500">
            {lead.fromWeb ? "Lo pidió desde la web" : "Cargado en recepción"} el {formatDate(lead.createdAt)}
            {lead.referralSource && ` · ${REFERRAL_LABEL[lead.referralSource]}`}
            {lead.referralDetail && ` (${lead.referralDetail})`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge className={LEAD_STATUS_CLASS[lead.status]}>{LEAD_STATUS_LABEL[lead.status]}</Badge>
          {wa && (
            <a href={wa} target="_blank" rel="noreferrer" className={buttonClass({ variant: "secondary", size: "sm" })}>
              WhatsApp
            </a>
          )}
          {open ? (
            <Link href={`/admin/socios/nuevo?lead=${lead.id}`} className={buttonClass({ size: "sm" })}>
              Inscribir como alumno
            </Link>
          ) : (
            lead.member && (
              <Link href={`/admin/socios/${lead.member.id}`} className={buttonClass({ size: "sm" })}>
                Ver ficha del alumno
              </Link>
            )
          )}
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card>
            <CardHeader title="Clase de prueba" />
            <div className="space-y-4 p-5 text-sm">
              {lead.trialSession ? (
                <p className="text-white">
                  {trialLabel(lead.trialSession)}
                  {past ? <span className="text-ink-500"> (ya pasó)</span> : null}
                </p>
              ) : (
                <p className="text-ink-500">Todavía no tiene clase agendada.</p>
              )}
              {lead.status === "LOST" && <p className="text-ink-400">No siguió: {lead.lostReason}</p>}
              {lead.status === "CONVERTED" && lead.convertedAt && (
                <p className="text-emerald-300">Se inscribió el {formatDate(lead.convertedAt)}.</p>
              )}

              {open && lead.status !== "LOST" && (
                <div className="flex flex-wrap gap-2">
                  {lead.trialSession && lead.status !== "ATTENDED" && (
                    <StatusButton id={lead.id} status="ATTENDED" label="Vino a la clase" primary />
                  )}
                  {lead.trialSession && lead.status !== "NO_SHOW" && (
                    <StatusButton id={lead.id} status="NO_SHOW" label="No vino" />
                  )}
                  {lead.status !== "NEW" && <StatusButton id={lead.id} status="NEW" label="Quitar la clase agendada" />}
                </div>
              )}
              {lead.status === "LOST" && <StatusButton id={lead.id} status="NEW" label="Reabrir" />}
            </div>
            {open && lead.status !== "LOST" && (
              <div className="border-t border-ink-800">
                <p className="px-5 pt-4 text-xs font-semibold tracking-wide text-ink-400 uppercase">
                  {lead.trialSession ? "Cambiar o volver a agendar" : "Agendar"}
                </p>
                <ScheduleTrialForm leadId={lead.id} slots={slots} disciplineId={lead.disciplineId} hasEmail={!!lead.email} />
              </div>
            )}
          </Card>

          {open && (
            <Card>
              <CardHeader title="Datos" />
              <LeadForm
                disciplines={disciplines.map((d) => ({ id: d.id, name: d.name }))}
                slots={slots}
                lead={{
                  id: lead.id,
                  firstName: lead.firstName,
                  lastName: lead.lastName,
                  dni: lead.dni,
                  email: lead.email,
                  phone: lead.phone,
                  birthDate: lead.birthDate ? toDateInput(lead.birthDate) : null,
                  disciplineId: lead.disciplineId,
                  referralSource: lead.referralSource,
                  referralDetail: lead.referralDetail,
                  notes: lead.notes,
                }}
              />
            </Card>
          )}
        </div>

        <div className="space-y-6">
          {open && (
            <Card>
              <CardHeader title="Seguimiento" description="El sistema lo manda solo unos días después de la clase (configurable en Correos)." />
              <div className="p-5">
                {lead.email ? <FollowupButton leadId={lead.id} /> : <p className="text-xs text-ink-500">No tiene email: usá WhatsApp.</p>}
              </div>
            </Card>
          )}

          <Card>
            <CardHeader title="Correos enviados" />
            {lead.emails.length === 0 ? (
              <p className="p-5 text-xs text-ink-500">Ninguno todavía.</p>
            ) : (
              <ul className="divide-y divide-ink-850 text-sm">
                {lead.emails.map((e) => (
                  <li key={e.id} className="px-5 py-2.5">
                    <Link href={`/admin/correos?log=${e.id}`} className="text-ink-200 hover:text-white">
                      {e.subject}
                    </Link>
                    <span className="block text-xs text-ink-500">
                      {formatDateTime(e.createdAt)} · {e.status === "SIMULATED" ? "modo prueba" : e.status === "SENT" ? "enviado" : e.status.toLowerCase()}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {open && lead.status !== "LOST" && (
            <Card>
              <CardHeader title="No siguió" />
              <form action={loseLeadAction} className="space-y-3 p-5">
                <input type="hidden" name="id" value={lead.id} />
                <Field label="Motivo">
                  <Select name="reason" defaultValue={LOST_REASONS[0]}>
                    {LOST_REASONS.map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                  </Select>
                </Field>
                <Input name="reasonOther" placeholder="Si es «Otro», cuál" />
                <Button size="sm" variant="secondary" className="w-full">
                  Marcar que no siguió
                </Button>
              </form>
            </Card>
          )}

          {open && (
            <form action={deleteLeadAction}>
              <input type="hidden" name="id" value={lead.id} />
              <button className="text-xs text-ink-600 hover:text-rose-400">Borrar este interesado</button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

function StatusButton({ id, status, label, primary }: { id: string; status: string; label: string; primary?: boolean }) {
  return (
    <form action={setLeadStatusAction}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <Button size="sm" variant={primary ? "primary" : "secondary"}>
        {label}
      </Button>
    </form>
  );
}
