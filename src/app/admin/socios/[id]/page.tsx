import Link from "next/link";
import { notFound } from "next/navigation";

import { PaymentLinksPanel, SendQrButton, type LinkView } from "@/components/billing-panel";
import { EditInsuranceForm, InsuranceForm } from "@/components/insurance-forms";
import { MemberForm } from "@/components/member-form";
import { CancelDebtForm, ChangePlanForm, DiscountForm } from "@/components/membership-edit-forms";
import { ChargeForm, PaymentForm, RenewForm } from "@/components/membership-forms";
import {
  Badge,
  Button,
  buttonClass,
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
import { requireUser, STAFF_ROLES } from "@/lib/auth";
import { manualAttendanceAction } from "@/lib/actions/attendance";
import { toggleMarketingAction } from "@/lib/actions/emails";
import { deleteInsuranceAction } from "@/lib/actions/insurance";
import {
  deleteMemberAction,
  cancelChargeAction,
  deletePaymentAction,
  reactivateMemberAction,
  suspendMemberAction,
} from "@/lib/actions/members";
import { memberDebt, membershipDueMap } from "@/lib/debt";
import { emailMode, recipientOf } from "@/lib/email";
import { getGym } from "@/lib/gym";
import {
  INSURANCE_CLASS,
  INSURANCE_LABEL,
  INSURANCE_NAME,
  insuranceEnd,
  insuranceState,
  renewalStart,
} from "@/lib/insurance";
import { LEAVE_REASONS } from "@/lib/leave";
import { mpMode } from "@/lib/mercadopago";
import { memberPromotionContext, offerablePromotions } from "@/lib/promotion-service";
import { STATUS_CLASS, statusText } from "@/lib/membership";
import { linkUrl, renewalSpec } from "@/lib/payment-links";
import { prisma } from "@/lib/prisma";
import { membershipLabel, toPlanOption } from "@/lib/plans";
import {
  getMember,
  listDisciplines,
  listPlans,
  memberAttendanceStats,
  memberOptions,
  staffOptions,
} from "@/lib/queries";
import { REFERRAL_LABEL } from "@/lib/referral";
import { memberQrDataUrl } from "@/lib/qr";
import {
  calendarDaysUntil,
  cn,
  daysUntil,
  formatDate,
  formatDateTime,
  formatMoney,
  formatTime,
  initials,
  isMinor,
  toDateInput,
  whatsappUrl,
  dniText,
} from "@/lib/utils";

export const dynamic = "force-dynamic";

const METHOD_LABEL: Record<string, string> = {
  CASH: "Efectivo",
  TRANSFER: "Transferencia",
  CARD: "Tarjeta",
  MERCADOPAGO: "Mercado Pago",
  OTHER: "Otro",
};

const EMAIL_KIND_LABEL: Record<string, string> = {
  WELCOME: "Bienvenida",
  PAYMENT_RECEIVED: "Confirmación de pago",
  QR_CARD: "Carnet QR",
  PAYMENT_LINK: "Link de pago",
  DUE_REMINDER: "Aviso de vencimiento",
  INACTIVITY: "Inactividad",
  PROMOTION: "Promoción",
  TEST: "Prueba",
};

const EMAIL_STATUS_LABEL: Record<string, string> = {
  QUEUED: "en cola",
  SENT: "enviado",
  SIMULATED: "modo prueba",
  FAILED: "error",
};

/**
 * Etapa de una cuota por fechas (no por el estado guardado): una cuota
 * renovada por adelantado sigue vigente hasta su fin y la nueva es "próxima".
 */
function quotaPhase(m: { status: string; startDate: Date; endDate: Date }) {
  if (m.status === "CANCELLED") return "cancelled" as const;
  if (daysUntil(m.endDate) < 0) return "ended" as const;
  if (daysUntil(m.startDate) > 0) return "upcoming" as const;
  return "current" as const;
}

const PHASE = {
  current: { label: "Vigente", className: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30" },
  upcoming: { label: "Próxima", className: "bg-sky-500/15 text-sky-300 ring-sky-500/30" },
  ended: { label: "Finalizada", className: "" },
  cancelled: { label: "Cancelada", className: "" },
};

const CHECKIN_METHOD_LABEL: Record<string, string> = {
  QR_KIOSK: "QR",
  DNI_KIOSK: "DNI",
  FRONT_DESK: "recepción",
};

export default async function MemberDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUser(STAFF_ROLES);
  const { id } = await params;
  const [member, plans, disciplines, attendanceStats, members, staff] = await Promise.all([
    getMember(id),
    listPlans(true),
    listDisciplines(true),
    memberAttendanceStats(id),
    memberOptions(),
    staffOptions(),
  ]);

  if (!member) notFound();

  const gym = await getGym();
  const payMode = mpMode();
  const isManager = user.role === "OWNER" || user.role === "ADMIN";
  const [debt, dueMap, links, emailLogs, renewal, [promotions, promotionBase]] = await Promise.all([
    memberDebt(gym.id, member.id),
    membershipDueMap(gym.id, member.id),
    payMode === "off"
      ? []
      : prisma.paymentLink.findMany({
          where: { memberId: member.id },
          orderBy: { createdAt: "desc" },
          take: 8,
        }),
    prisma.emailLog.findMany({
      where: { memberId: member.id },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { id: true, kind: true, subject: true, status: true, createdAt: true, to: true },
    }),
    payMode === "off" ? null : renewalSpec(gym.id, member.id),
    offerablePromotions(gym.id).then(
      async (rules) => [rules, await memberPromotionContext(gym.id, member.id, rules)] as const,
    ),
  ]);
  const openLeave = member.suspended ? member.leaves.find((l) => !l.endedAt) : undefined;
  const debtOptions = debt.items.map((i) => ({
    ref: i.ref,
    label: `${i.label} (${formatDate(i.startDate)})`,
    due: formatMoney(i.due),
    listPrice: i.price + i.discount,
    paid: i.paid,
  }));
  // Lo que debe, más lo que ya tiene un descuento (para cambiarlo o quitarlo).
  const discountItems = [
    ...debtOptions.map((d) => ({ ref: d.ref, label: `${d.label} — debe ${d.due}` })),
    ...[
      ...member.memberships
        .filter((m) => m.status !== "CANCELLED" && m.trackBalance && m.discountAmount)
        .map((m) => ({ ref: `m:${m.id}`, label: `cuota ${membershipLabel(m) ?? m.plan.name} (${formatDate(m.startDate)})` })),
      ...member.charges
        .filter((c) => !c.cancelled && c.discountAmount)
        .map((c) => ({ ref: `c:${c.id}`, label: `${c.concept} (${formatDate(c.date)})` })),
    ].filter((i) => !debtOptions.some((d) => d.ref === i.ref)),
  ];
  // Cuotas a las que se les puede cambiar el plan: vigentes o próximas.
  const quotas = member.memberships
    .filter((m) => m.status !== "CANCELLED")
    .map((m) => ({
      id: m.id,
      label: `${membershipLabel(m) ?? m.plan.name} · vence ${formatDate(m.endDate)}`,
      planId: m.planId,
      disciplineId: m.disciplineId,
      canChangePlan: m.endDate > new Date() && !m.groupId,
    }));
  const linkViews: LinkView[] = links.map((l) => {
    const url = linkUrl(l.token);
    return {
      id: l.id,
      title: l.title,
      amount: formatMoney(l.amount),
      url,
      whatsappUrl: whatsappUrl(
        member.phone ?? member.guardianPhone,
        `Hola ${member.firstName}! Te paso el link para pagar ${l.title} (${formatMoney(l.amount)}) con Mercado Pago: ${url}`,
      ),
      status: l.status,
      expired: l.expiresAt < new Date(),
      dateLabel:
        l.status === "PAID" && l.paidAt
          ? `pagado el ${formatDate(l.paidAt)}`
          : `creado el ${formatDate(l.createdAt)} · vence el ${formatDate(l.expiresAt)}`,
      note: l.note,
    };
  });

  const qrDataUrl = await memberQrDataUrl(member.qrToken);
  const end = member.currentMembership?.endDate;
  const days = end ? daysUntil(end) : null;
  const totalPaid = member.payments.reduce((acc, p) => acc + Number(p.amount), 0);
  const photoUrl = member.photo
    ? `/admin/socios/${member.id}/foto?v=${member.photo.updatedAt.getTime()}`
    : null;
  const insurance = member.insurances[0] ?? null;
  const insuranceNow = insuranceState(insurance);
  const insuranceDays = insurance ? calendarDaysUntil(insurance.endDate) : 0;
  const minor = isMinor(member.birthDate);
  const referral = member.referralSource
    ? [
        REFERRAL_LABEL[member.referralSource],
        member.referredByMember
          ? `${member.referredByMember.firstName} ${member.referredByMember.lastName}`
          : member.referredByUser?.name,
        member.referralDetail,
      ]
        .filter(Boolean)
        .join(" · ")
    : null;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/socios" className="text-xs text-ink-500 hover:text-white">
          ← Volver a alumnos
        </Link>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3 sm:gap-4">
            {photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={photoUrl}
                alt=""
                className="size-12 shrink-0 rounded-2xl object-cover sm:size-14"
              />
            ) : (
              <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-ink-800 text-base font-black text-white sm:size-14 sm:text-lg">
                {initials(member.firstName, member.lastName)}
              </div>
            )}
            <div className="min-w-0">
              <h1 className="text-xl font-black tracking-tight text-white uppercase sm:text-2xl">
                {member.firstName} {member.lastName}
              </h1>
              <p className="text-sm text-ink-400">
                {dniText(member.dni)} · alumno desde {formatDate(member.joinedAt)}
              </p>
              {openLeave && (
                <p className="mt-0.5 text-xs text-rose-300">
                  De baja desde el {formatDate(openLeave.startedAt)} · {openLeave.reason}
                  {openLeave.notes ? ` — ${openLeave.notes}` : ""}
                </p>
              )}
              <Badge className={cn("mt-1.5 sm:hidden", STATUS_CLASS[member.status])}>
                {statusText(member)}
              </Badge>
            </div>
            <Badge className={cn("hidden sm:inline-flex", STATUS_CLASS[member.status])}>
              {statusText(member)}
            </Badge>
          </div>

          <div className="flex w-full gap-2 sm:w-auto">
            <form action={manualAttendanceAction} className="flex-1 sm:flex-none">
              <input type="hidden" name="memberId" value={member.id} />
              <Button variant="secondary" size="sm" className="w-full sm:w-auto">
                Marcar asistencia
              </Button>
            </form>
            {isManager && member.suspended && (
              <form action={reactivateMemberAction} className="flex-1 sm:flex-none">
                <input type="hidden" name="id" value={member.id} />
                <Button variant="secondary" size="sm" className="w-full sm:w-auto">
                  Reactivar
                </Button>
              </form>
            )}
            {isManager && !member.suspended && (
              <details className="relative flex-1 sm:flex-none">
                <summary
                  className={cn(
                    buttonClass({ variant: "danger", size: "sm" }),
                    "w-full cursor-pointer list-none sm:w-auto",
                  )}
                >
                  Dar de baja
                </summary>
                <form
                  action={suspendMemberAction}
                  className="absolute right-0 z-20 mt-2 w-72 space-y-3 rounded-xl bg-ink-900 p-4 shadow-xl ring-1 ring-ink-700"
                >
                  <input type="hidden" name="id" value={member.id} />
                  <p className="text-xs text-ink-400">
                    Deja de figurar como activo y no recibe avisos. Se puede reactivar.
                  </p>
                  <label className="block text-xs text-ink-300">
                    Motivo
                    <select
                      name="reason"
                      required
                      defaultValue=""
                      className="mt-1 w-full rounded-lg bg-ink-950 px-2 py-1.5 text-sm text-white ring-1 ring-ink-700"
                    >
                      <option value="" disabled>
                        Elegí un motivo
                      </option>
                      {LEAVE_REASONS.map((r) => (
                        <option key={r}>{r}</option>
                      ))}
                    </select>
                  </label>
                  <input
                    name="reasonOther"
                    placeholder="Si es «Otro», cuál"
                    className="w-full rounded-lg bg-ink-950 px-2 py-1.5 text-sm text-white ring-1 ring-ink-700"
                  />
                  <label className="block text-xs text-ink-300">
                    Fecha de la baja
                    <input
                      type="date"
                      name="startedAt"
                      defaultValue={toDateInput(new Date())}
                      className="mt-1 w-full rounded-lg bg-ink-950 px-2 py-1.5 text-sm text-white ring-1 ring-ink-700"
                    />
                  </label>
                  <input
                    name="notes"
                    placeholder="Nota (opcional)"
                    className="w-full rounded-lg bg-ink-950 px-2 py-1.5 text-sm text-white ring-1 ring-ink-700"
                  />
                  <Button variant="danger" size="sm" className="w-full">
                    Confirmar baja
                  </Button>
                </form>
              </details>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-5">
        <Card className="p-4">
          <p className="label mb-1">Cuota vigente</p>
          <p className="text-lg font-bold text-white">
            {member.currentMembership ? member.currentMembership.plan.name : "Sin plan"}
          </p>
          <p className="text-xs text-ink-500">
            {member.currentMembership
              ? membershipLabel(member.currentMembership)?.replace(`${member.currentMembership.plan.name} — `, "")
              : ""}
            {member.currentMembership?.groupId ? " · plan familiar" : ""}
            {end
              ? ` · ${days! >= 0 ? `vence el ${formatDate(end)} (${days} días)` : `venció hace ${Math.abs(days!)} días`}`
              : member.currentMembership
                ? ""
                : "Nunca registró una cuota"}
          </p>
        </Card>
        <Card className="p-4">
          <p className="label mb-1">Asistencias</p>
          <p className="text-lg font-bold text-white">{attendanceStats.total}</p>
          <p className="text-xs text-ink-500">
            {attendanceStats.month} este mes · prom. {attendanceStats.weeklyAverage}/semana
          </p>
        </Card>
        <Card className="p-4">
          <p className="label mb-1">Reservas activas</p>
          <p className="text-lg font-bold text-white">{member.bookings.length}</p>
          <p className="text-xs text-ink-500">turnos tomados</p>
        </Card>
        <Card className={cn("p-4", debt.total > 0 && "ring-1 ring-rose-500/40")}>
          <p className="label mb-1">Saldo</p>
          <p className={cn("text-lg font-bold", debt.total > 0 ? "text-rose-400" : "text-emerald-400")}>
            {debt.total > 0 ? `Debe ${formatMoney(debt.total)}` : "Al día"}
          </p>
          <p className="text-xs text-ink-500">
            Pagó {formatMoney(totalPaid)} en {member.payments.length} movimiento
            {member.payments.length === 1 ? "" : "s"}
          </p>
        </Card>
        <Card className="col-span-2 p-4 xl:col-span-1">
          <p className="label mb-1">{INSURANCE_NAME}</p>
          <Badge className={INSURANCE_CLASS[insuranceNow]}>{INSURANCE_LABEL[insuranceNow]}</Badge>
          <p className="mt-1 text-xs text-ink-500">
            {insurance
              ? `${insuranceDays >= 0 ? "Vence" : "Venció"} el ${formatDate(insurance.endDate)} · pagado el ${formatDate(insurance.paidAt)}`
              : "No figura si lo pagó."}
          </p>
          {isManager && (
            <a href="#seguro" className="mt-1 inline-block text-xs font-semibold text-brand-400 hover:underline">
              {insurance ? "Renovar o corregir" : "Registrar"}
            </a>
          )}
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6">
          <Card>
            <CardHeader
              title="Carnet QR"
              description="Para escanear en recepción. Es único y permanente."
            />
            <div className="flex flex-col items-center gap-3 p-5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={qrDataUrl}
                alt={`QR de ${member.firstName} ${member.lastName}`}
                className="size-48 rounded-xl bg-white p-2"
              />
              <a
                href={qrDataUrl}
                download={`qr-${member.dni ?? member.lastName}.png`}
                className="text-xs font-semibold text-brand-400 hover:underline"
              >
                Descargar para imprimir
              </a>
              <SendQrButton memberId={member.id} hasEmail={Boolean(recipientOf(member))} />
            </div>
          </Card>

          <Card>
            <CardHeader title="Renovar cuota" />
            {plans.length === 0 ? (
              <EmptyState
                title="No hay planes cargados"
                description="Creá un plan en la sección Planes para poder cobrar cuotas."
              />
            ) : (
              <RenewForm
                memberId={member.id}
                plans={plans.map(toPlanOption)}
                disciplines={disciplines.map((d) => ({ id: d.id, name: d.name }))}
                members={members}
                promotions={promotions}
                promotionBase={promotionBase}
                canLoadPaid={isManager}
              />
            )}
          </Card>

          {isManager && (member.memberships.length > 0 || discountItems.length > 0) && (
            <Card>
              <CardHeader
                title="Modificar cuota"
                description="Cambios sobre una cuota ya registrada."
              />
              <div className="divide-y divide-ink-800">
                {quotas.some((q) => q.canChangePlan) && (
                  <details>
                    <summary className="cursor-pointer px-5 py-3 text-sm font-semibold text-brand-400">
                      Cambiar de plan
                    </summary>
                    <ChangePlanForm
                      memberId={member.id}
                      quotas={quotas.filter((q) => q.canChangePlan)}
                      plans={plans.map(toPlanOption)}
                      disciplines={disciplines.map((d) => ({ id: d.id, name: d.name }))}
                    />
                  </details>
                )}
                <details>
                  <summary className="cursor-pointer px-5 py-3 text-sm font-semibold text-brand-400">
                    Aplicar un descuento
                  </summary>
                  <DiscountForm memberId={member.id} items={discountItems} />
                </details>
              </div>
            </Card>
          )}

          {payMode !== "off" && (
            <Card>
              <CardHeader
                title="Cobro online"
                description="Link de Mercado Pago: al pagarse, se registra el pago y se renueva la cuota sola."
              />
              <PaymentLinksPanel
                memberId={member.id}
                links={linkViews}
                debts={debtOptions}
                renewal={
                  renewal?.spec
                    ? { label: renewal.spec.label, amount: formatMoney(renewal.spec.amount) }
                    : { error: renewal?.error ?? "No se puede generar un link de renovación." }
                }
                testMode={payMode === "simulated"}
              />
            </Card>
          )}

          <Card>
            <CardHeader
              title={debt.total > 0 ? "Registrar pago" : "Otro cobro"}
              description={
                debt.total > 0 ? `Debe ${formatMoney(debt.total)}: el pago se aplica a la cuota o cargo elegido.` : undefined
              }
            />
            <PaymentForm memberId={member.id} debts={debtOptions} canDiscount={isManager} />
          </Card>

          {isManager && debt.total > 0 && (
            <Card>
              <CardHeader
                title="Cancelar deuda"
                description="Deja de reclamarla sin marcarla como pagada: no suma a la caja."
              />
              <CancelDebtForm memberId={member.id} debts={debtOptions} />
            </Card>
          )}

          <Card>
            <CardHeader
              title="Cargar deuda"
              description="Para lo que no es una cuota: matrícula, indumentaria, examen. Suma al saldo hasta que se paga."
            />
            <ChargeForm memberId={member.id} />
          </Card>

          <div id="seguro" className="scroll-mt-20">
            <Card>
              <CardHeader
                title={INSURANCE_NAME}
                description={
                  insurance
                    ? "Dura 6 meses y va aparte de la cuota."
                    : `Sin registrar. Contando desde el alta (${formatDate(member.joinedAt)}) vencería el ${insuranceEnd(toDateInput(member.joinedAt)).split("-").reverse().join("/")}.`
                }
              />
              {member.insurances.length > 0 && (
                <ul className="divide-y divide-ink-850 border-b border-ink-800 text-sm">
                  {member.insurances.map((s) => {
                    const state = insuranceState(s);
                    return (
                      <li key={s.id} className="px-5 py-3">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="font-medium text-white">
                              {formatDate(s.startDate)} → {formatDate(s.endDate)}
                            </p>
                            <p className="text-xs text-ink-500">
                              Pagado el {formatDate(s.paidAt)}
                              {s.payment ? ` · ${formatMoney(s.payment.amount)}` : " · sin cobro en la caja"}
                            </p>
                          </div>
                          <Badge className={cn("shrink-0", INSURANCE_CLASS[state])}>
                            {calendarDaysUntil(s.startDate) > 0 ? "Próximo" : INSURANCE_LABEL[state]}
                          </Badge>
                        </div>
                        {isManager && (
                          <details className="mt-1">
                            <summary className="cursor-pointer text-xs font-semibold text-brand-400">Corregir</summary>
                            <EditInsuranceForm
                              id={s.id}
                              startDate={toDateInput(s.startDate)}
                              paidAt={toDateInput(s.paidAt)}
                            />
                            <form action={deleteInsuranceAction} className="pt-2">
                              <input type="hidden" name="id" value={s.id} />
                              <button className="text-xs text-ink-500 hover:text-rose-400">
                                Eliminar este seguro{s.payment ? " (el cobro queda en Pagos)" : ""}
                              </button>
                            </form>
                          </details>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
              {isManager && (
                <InsuranceForm
                  memberId={member.id}
                  renewing={Boolean(insurance)}
                  chargeStart={renewalStart(insurance)}
                  joinedAt={toDateInput(member.joinedAt)}
                  today={toDateInput(new Date())}
                />
              )}
            </Card>
          </div>

          <Card>
            <CardHeader title="Ficha" />
            <dl className="divide-y divide-ink-850 text-sm">
              {[
                ["Email", member.email],
                ["Teléfono", member.phone],
                ["Nacimiento", member.birthDate ? formatDate(member.birthDate) : null],
                ["Domicilio", member.address],
                ["Emergencia", member.emergencyName],
                ["Tel. emergencia", member.emergencyPhone],
                ["Salud", member.medicalNotes],
                ["Notas", member.notes],
                ["Cómo llegó", referral],
                ...(minor || member.guardianName
                  ? [
                      [
                        "Tutor",
                        member.guardianName
                          ? [
                              member.guardianName,
                              member.guardianRelationship,
                              member.guardianDni && `DNI ${member.guardianDni}`,
                              member.guardianPhone,
                              member.guardianEmail,
                            ]
                              .filter(Boolean)
                              .join(" · ")
                          : "⚠ Menor sin tutor cargado",
                      ],
                    ]
                  : []),
                [
                  "Recomendó a",
                  member.referrals.map((r) => `${r.firstName} ${r.lastName}`).join(", ") || null,
                ],
              ].map(([k, v]) => (
                <div
                  key={k as string}
                  className="px-4 py-2.5 sm:flex sm:gap-3 sm:px-5"
                >
                  <dt className="text-xs text-ink-500 sm:w-32 sm:shrink-0 sm:text-sm">
                    {k}
                  </dt>
                  <dd className="break-words text-ink-200">{(v as string) || "—"}</dd>
                </div>
              ))}
            </dl>
          </Card>
        </div>

        <div className="space-y-6 xl:col-span-2">
          <Card>
            <CardHeader title="Historial de cuotas" />
            {member.memberships.length === 0 ? (
              <EmptyState title="Todavía no registró cuotas." />
            ) : (
              <>
                <MobileList>
                  {member.memberships.map((m) => {
                    const phase = quotaPhase(m);
                    return (
                      <MobileItem key={m.id}>
                        <MobileItemTop>
                          <span className="font-semibold text-white">
                            {m.plan.name}
                            <span className="ml-1.5 text-xs font-normal text-ink-500">
                              {membershipLabel(m)?.replace(`${m.plan.name} — `, "")}
                              {m.groupId ? " · familiar" : ""}
                            </span>
                          </span>
                          <Badge className={cn("shrink-0", PHASE[phase].className)}>
                            {PHASE[phase].label}
                          </Badge>
                        </MobileItemTop>
                        <MobileMeta>
                          {formatDate(m.startDate)} → {formatDate(m.endDate)} ·{" "}
                          {formatMoney(m.price)}
                          {m.discountAmount
                            ? ` (${m.discountReason ?? "descuento"}: −${formatMoney(m.discountAmount)})`
                            : ""}
                          {(dueMap.get(m.id)?.due ?? 0) > 0 && (
                            <span className="ml-1 font-semibold text-rose-400">
                              · debe {formatMoney(dueMap.get(m.id)!.due)}
                            </span>
                          )}
                        </MobileMeta>
                        {m.notes && <p className="mt-1 text-xs text-ink-500">{m.notes}</p>}
                      </MobileItem>
                    );
                  })}
                </MobileList>

                <DesktopTable>
                  <Table>
                    <thead>
                      <tr>
                        <Th>Plan</Th>
                        <Th>Desde</Th>
                        <Th>Hasta</Th>
                        <Th>Importe</Th>
                        <Th>Estado</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {member.memberships.map((m) => (
                        <tr key={m.id}>
                          <Td className="font-medium text-white">
                            {m.plan.name}
                            <span className="ml-1.5 text-xs font-normal text-ink-500">
                              {membershipLabel(m)?.replace(`${m.plan.name} — `, "")}
                              {m.groupId ? " · familiar" : ""}
                            </span>
                            {m.notes && (
                              <span className="block text-xs font-normal text-ink-500">{m.notes}</span>
                            )}
                          </Td>
                          <Td className="text-ink-400">{formatDate(m.startDate)}</Td>
                          <Td className="text-ink-400">{formatDate(m.endDate)}</Td>
                          <Td>
                            {formatMoney(m.price)}
                            {m.discountAmount && (
                              <span
                                className="block text-xs text-ink-500"
                                title={m.discountReason ?? undefined}
                              >
                                {m.discountReason ?? "Descuento"}: −{formatMoney(m.discountAmount)}
                              </span>
                            )}
                            {(dueMap.get(m.id)?.due ?? 0) > 0 && (
                              <span className="ml-1.5 text-xs font-semibold text-rose-400">
                                debe {formatMoney(dueMap.get(m.id)!.due)}
                              </span>
                            )}
                          </Td>
                          <Td>
                            <Badge className={PHASE[quotaPhase(m)].className}>
                              {PHASE[quotaPhase(m)].label}
                            </Badge>
                          </Td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </DesktopTable>
              </>
            )}
          </Card>

          {member.charges.length > 0 && (
            <Card>
              <CardHeader title="Cargos" description="Deudas que no son cuotas." />
              <ul className="divide-y divide-ink-850 text-sm">
                {member.charges.map((c) => {
                  const paid = c.payments.reduce((acc, p) => acc + Number(p.amount), 0);
                  const due = Math.max(Number(c.amount) - paid, 0);
                  return (
                    <li key={c.id} className="flex items-center justify-between gap-3 px-5 py-3">
                      <div className="min-w-0">
                        <p className={cn("font-medium text-white", c.cancelled && "text-ink-500 line-through")}>
                          {c.concept}
                        </p>
                        <p className="text-xs text-ink-500">
                          {formatDate(c.date)} · {formatMoney(c.amount)}
                          {c.discountAmount
                            ? ` (${c.discountReason ?? "descuento"}: −${formatMoney(c.discountAmount)})`
                            : ""}
                          {c.notes ? ` · ${c.notes}` : ""}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        {c.cancelled ? (
                          <Badge className="bg-ink-800 text-ink-400 ring-ink-700">Anulado</Badge>
                        ) : due > 0.009 ? (
                          <span className="font-semibold text-rose-400">debe {formatMoney(due)}</span>
                        ) : (
                          <Badge className="bg-emerald-500/10 text-emerald-300 ring-emerald-500/30">Pagado</Badge>
                        )}
                        {!c.cancelled && due > 0.009 && (user.role === "OWNER" || user.role === "ADMIN") && (
                          <form action={cancelChargeAction}>
                            <input type="hidden" name="id" value={c.id} />
                            <button className="text-xs text-ink-600 hover:text-rose-400">anular</button>
                          </form>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}

          <Card>
            <CardHeader title="Pagos" />
            {member.payments.length === 0 ? (
              <EmptyState title="Sin pagos registrados." />
            ) : (
              <>
                <MobileList>
                  {member.payments.map((p) => (
                    <MobileItem key={p.id}>
                      <MobileItemTop>
                        <span className="font-semibold text-white">
                          {p.concept ?? "Pago"}
                        </span>
                        <span className="shrink-0 font-semibold text-white">
                          {formatMoney(p.amount)}
                        </span>
                      </MobileItemTop>
                      <div className="flex items-center justify-between gap-3">
                        <MobileMeta>
                          {formatDate(p.paidAt)} · {METHOD_LABEL[p.method]}
                        </MobileMeta>
                        {(user.role === "OWNER" || user.role === "ADMIN") && (
                          <form action={deletePaymentAction}>
                            <input type="hidden" name="id" value={p.id} />
                            <button className="px-2 py-1 text-xs text-ink-500 hover:text-rose-400">
                              eliminar
                            </button>
                          </form>
                        )}
                      </div>
                    </MobileItem>
                  ))}
                </MobileList>

                <DesktopTable>
                  <Table>
                    <thead>
                      <tr>
                        <Th>Fecha</Th>
                        <Th>Concepto</Th>
                        <Th>Medio</Th>
                        <Th>Importe</Th>
                        <Th />
                      </tr>
                    </thead>
                    <tbody>
                      {member.payments.map((p) => (
                        <tr key={p.id}>
                          <Td className="text-ink-400">{formatDate(p.paidAt)}</Td>
                          <Td className="text-white">{p.concept ?? "Pago"}</Td>
                          <Td className="text-ink-400">{METHOD_LABEL[p.method]}</Td>
                          <Td className="font-semibold">{formatMoney(p.amount)}</Td>
                          <Td className="text-right">
                            {(user.role === "OWNER" || user.role === "ADMIN") && (
                              <form action={deletePaymentAction}>
                                <input type="hidden" name="id" value={p.id} />
                                <button className="text-xs text-ink-600 hover:text-rose-400">
                                  eliminar
                                </button>
                              </form>
                            )}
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
              title="Graduaciones"
              action={
                <Link
                  href={`/admin/graduaciones?memberId=${member.id}`}
                  className="text-xs font-semibold text-brand-400 hover:underline"
                >
                  Registrar graduación →
                </Link>
              }
            />
            {member.graduations.length === 0 ? (
              <EmptyState title="Todavía no tiene graduaciones registradas." />
            ) : (
              <ul className="divide-y divide-ink-850 text-sm">
                {member.graduations.map((g) => (
                  <li key={g.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
                    <span className="text-ink-200">
                      <span className="font-medium text-white">{g.discipline.name}</span> ·{" "}
                      {g.rank.name}
                      {g.stripes ? ` (${g.stripes} grado${g.stripes === 1 ? "" : "s"})` : ""}
                    </span>
                    <span className="shrink-0 text-xs text-ink-600">
                      {formatDate(g.grantedAt)}
                      {g.grantedBy ? ` · ${g.grantedBy.name}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader
              title="Correos"
              description={
                recipientOf(member)
                  ? `Se envían a ${recipientOf(member)}${!member.email && member.guardianEmail ? " (tutor)" : ""}.${emailMode() === "simulated" ? " Modo prueba: se registran pero no salen." : ""}`
                  : "Sin email cargado: no recibe avisos."
              }
              action={
                isManager ? (
                  <form action={toggleMarketingAction}>
                    <input type="hidden" name="memberId" value={member.id} />
                    <button className="text-xs font-semibold text-brand-400 hover:underline">
                      {member.marketingOptOut ? "Volver a mandarle promociones" : "No mandarle promociones"}
                    </button>
                  </form>
                ) : undefined
              }
            />
            {member.marketingOptOut && (
              <p className="px-5 pt-3 text-xs text-amber-300">
                Se dio de baja de promociones. Los avisos de cuota le siguen llegando.
              </p>
            )}
            {emailLogs.length === 0 ? (
              <EmptyState title="Todavía no se le envió ningún correo." />
            ) : (
              <ul className="divide-y divide-ink-850 text-sm">
                {emailLogs.map((e) => (
                  <li key={e.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
                    <span className="min-w-0">
                      <span className="block truncate text-ink-200">{e.subject}</span>
                      <span className="text-xs text-ink-600">
                        {EMAIL_KIND_LABEL[e.kind] ?? e.kind} · {formatDateTime(e.createdAt)}
                      </span>
                    </span>
                    <span
                      className={cn(
                        "shrink-0 text-xs",
                        e.status === "FAILED" ? "text-rose-400" : e.status === "SENT" ? "text-emerald-400" : "text-ink-500",
                      )}
                    >
                      {EMAIL_STATUS_LABEL[e.status]}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <div className="grid gap-6 md:grid-cols-2">
            <Card>
              <CardHeader title="Últimas asistencias" />
              {member.attendances.length === 0 ? (
                <EmptyState title="Sin asistencias." />
              ) : (
                <ul className="max-h-72 divide-y divide-ink-850 overflow-y-auto text-sm">
                  {member.attendances.map((a) => (
                    <li key={a.id} className="flex justify-between px-5 py-2.5">
                      <span className="text-ink-200">
                        {formatDateTime(a.checkedInAt)}
                        <span className="ml-2 text-xs text-ink-600">
                          {a.discipline?.name ?? a.planName ?? "Pase libre"}
                        </span>
                      </span>
                      <span className="text-xs text-ink-600">
                        {CHECKIN_METHOD_LABEL[a.method] ?? a.method}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card>
              <CardHeader title="Reservas" />
              {member.bookings.length === 0 ? (
                <EmptyState title="Sin reservas." />
              ) : (
                <ul className="max-h-72 divide-y divide-ink-850 overflow-y-auto text-sm">
                  {member.bookings.map((b) => (
                    <li key={b.id} className="flex justify-between gap-3 px-5 py-2.5">
                      <span className="text-ink-200">
                        {b.session.gymClass.name}
                        <span className="ml-2 text-xs text-ink-600">
                          {formatDate(b.session.startsAt)} {formatTime(b.session.startsAt)}
                        </span>
                      </span>
                      <span className="text-xs text-ink-600">
                        {b.status === "ATTENDED" ? "asistió" : "reservado"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>
      </div>

      <details className="card group">
        <summary className="cursor-pointer px-5 py-4 text-sm font-semibold tracking-wide text-white uppercase">
          Editar datos del alumno
        </summary>
        <div className="border-t border-ink-800 p-5">
          <MemberForm
            member={{
              id: member.id,
              dni: member.dni,
              firstName: member.firstName,
              lastName: member.lastName,
              email: member.email,
              phone: member.phone,
              birthDate: member.birthDate ? member.birthDate.toISOString() : null,
              address: member.address,
              emergencyName: member.emergencyName,
              emergencyPhone: member.emergencyPhone,
              medicalNotes: member.medicalNotes,
              notes: member.notes,
              photoUrl,
              referralSource: member.referralSource,
              referralDetail: member.referralDetail,
              referredByMemberId: member.referredByMemberId,
              referredByUserId: member.referredByUserId,
              guardianName: member.guardianName,
              guardianDni: member.guardianDni,
              guardianPhone: member.guardianPhone,
              guardianEmail: member.guardianEmail,
              guardianRelationship: member.guardianRelationship,
            }}
            members={members}
            staff={staff}
          />
        </div>
      </details>

      {user.role === "OWNER" && (
        <details className="card">
          <summary className="cursor-pointer px-5 py-4 text-sm font-semibold tracking-wide text-rose-400 uppercase">
            Eliminar alumno
          </summary>
          <form action={deleteMemberAction} className="space-y-3 border-t border-ink-800 p-5">
            <input type="hidden" name="id" value={member.id} />
            <p className="text-sm text-ink-300">
              Se borran también sus cuotas, pagos, asistencias y graduaciones, y esos pagos dejan de
              contar en la caja. Si dejó de venir, mejor usá <strong>Dar de baja</strong>.
            </p>
            <label className="flex items-center gap-2 text-sm text-ink-200">
              <input type="checkbox" name="confirm" required className="size-4 accent-rose-600" />
              Entiendo que no se puede deshacer
            </label>
            <Button size="sm" variant="danger">
              Eliminar definitivamente
            </Button>
          </form>
        </details>
      )}
    </div>
  );
}
