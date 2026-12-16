import "server-only";

import { createHmac } from "node:crypto";
import { createTransport, type Transporter } from "nodemailer";
import type { EmailKind, Prisma } from "@prisma/client";

import { renderHtml, renderText, type EmailVars } from "./email-render";
import type { Gym } from "./gym";
import { prisma } from "./prisma";
import { memberQrPng } from "./qr";

// ------------------------------------------------------------ Configuración

export type EmailProvider = "gmail" | "smtp" | "resend";

/**
 * Por dónde salen los correos, según las variables cargadas:
 * - Gmail: GMAIL_USER + GMAIL_APP_PASSWORD (no necesita dominio propio).
 * - SMTP: SMTP_HOST + SMTP_USER + SMTP_PASS (Outlook, el correo del hosting…).
 * - Resend: RESEND_API_KEY + EMAIL_FROM (con dominio verificado).
 */
export function emailProvider(): EmailProvider | null {
  const env = process.env;
  if (env.GMAIL_USER && env.GMAIL_APP_PASSWORD) return "gmail";
  if (env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS) return "smtp";
  if (env.RESEND_API_KEY && env.EMAIL_FROM) return "resend";
  return null;
}

/** Dirección desde la que salen los correos (para mostrar en el panel). */
export function senderAddress(): string | null {
  switch (emailProvider()) {
    case "gmail":
      return process.env.GMAIL_USER!;
    case "smtp":
      return process.env.EMAIL_FROM || process.env.SMTP_USER!;
    case "resend":
      return process.env.EMAIL_FROM!;
    default:
      return null;
  }
}

/**
 * "live": hay proveedor y los correos salen.
 * "simulated": sin proveedor, los correos se registran pero no se envían —
 * sirve para probar todo el circuito antes de configurar el envío.
 */
export function emailMode(): "live" | "simulated" {
  return emailProvider() ? "live" : "simulated";
}

/** URL pública de la app, para links y la imagen del QR en los correos. */
export function appUrl(): string {
  const explicit = process.env.APP_URL?.replace(/\/$/, "");
  if (explicit) return explicit;
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL)
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return "http://localhost:3000";
}

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s) throw new Error("Falta AUTH_SECRET.");
  return s;
}

/** Token del link de baja: el id del alumno firmado (no se puede fabricar). */
export function unsubscribeToken(memberId: string): string {
  const sig = createHmac("sha256", secret()).update(`unsub:${memberId}`).digest("base64url");
  return `${memberId}.${sig.slice(0, 22)}`;
}

export function memberIdFromUnsubscribeToken(token: string): string | null {
  const [id] = token.split(".");
  return id && unsubscribeToken(id) === token ? id : null;
}

// --------------------------------------------------------- Plantillas base

type DefaultTemplate = {
  kind: EmailKind;
  name: string;
  subject: string;
  body: string;
  days?: number;
  enabled?: boolean;
};

export const DEFAULT_TEMPLATES: DefaultTemplate[] = [
  {
    kind: "WELCOME",
    name: "Bienvenida e inscripción",
    subject: "¡Bienvenido/a a {{academia}}, {{nombre}}!",
    body: `Hola {{nombre}}:

¡Bienvenido/a a {{academia}}! Ya quedaste inscripto/a.
{{#plan}}
Tu plan: {{plan}}. Vence el {{vencimiento}}.
{{/plan}}

Este es tu carnet. Mostralo en el kiosco de la entrada para registrar tu asistencia (también podés ingresar tu DNI):

{{qr}}

¡Nos vemos en el tatami!`,
  },
  {
    kind: "PAYMENT_RECEIVED",
    name: "Confirmación de pago",
    subject: "Recibimos tu pago — {{academia}}",
    body: `Hola {{nombre}}:

Recibimos tu pago de {{monto}} del {{fecha_pago}} ({{medio_pago}}). ¡Gracias!
{{#vencimiento}}
Tu cuota queda al día hasta el {{vencimiento}}.
{{/vencimiento}}
{{#deuda}}
Te queda un saldo pendiente de {{deuda}}.
{{/deuda}}

Este correo es un aviso de pago, no una factura.`,
  },
  {
    kind: "QR_CARD",
    name: "Envío del carnet QR",
    subject: "Tu carnet de {{academia}}",
    body: `Hola {{nombre}}:

Te enviamos tu carnet digital, con un código QR personal. Al llegar a cada clase, mostralo en la pantalla de recepción para registrar tu asistencia:

{{qr}}

Te recomendamos guardarlo en el celular para tenerlo siempre a mano. El código es personal e intransferible, y no cambia.

Ante cualquier consulta, podés responder este correo o acercarte a recepción.

Gracias por ser parte de {{academia}}.

¡Oss!`,
  },
  {
    kind: "PAYMENT_LINK",
    name: "Link de pago",
    subject: "Tu link de pago — {{academia}}",
    body: `Hola {{nombre}}:

Te mandamos el link para pagar {{plan}} ({{monto}}) con Mercado Pago:

{{link_pago}}

El link vence el {{vencimiento}}. Ante cualquier duda, escribinos.`,
  },
  {
    kind: "DUE_REMINDER",
    name: "Aviso 7 días antes",
    days: -7,
    subject: "Tu cuota vence el {{vencimiento}}",
    body: `Hola {{nombre}}:

Te recordamos que tu cuota de {{plan}} vence el {{vencimiento}} (faltan {{dias}} días).
{{#link_pago}}
Podés renovarla online ({{monto}}):

{{link_pago}}
{{/link_pago}}

Si ya la renovaste, ignorá este mensaje.`,
  },
  {
    kind: "DUE_REMINDER",
    name: "Aviso 3 días antes",
    days: -3,
    subject: "Faltan {{dias}} días para el vencimiento de tu cuota",
    body: `Hola {{nombre}}:

Tu cuota de {{plan}} vence el {{vencimiento}}.
{{#link_pago}}
Renovala online en un minuto ({{monto}}):

{{link_pago}}
{{/link_pago}}
{{^link_pago}}
Podés renovarla en recepción.
{{/link_pago}}`,
  },
  {
    kind: "DUE_REMINDER",
    name: "Aviso el día del vencimiento",
    days: 0,
    subject: "Hoy vence tu cuota",
    body: `Hola {{nombre}}:

Hoy vence tu cuota de {{plan}}. Para seguir entrenando sin cortes, renovala hoy.
{{#link_pago}}

{{link_pago}}
{{/link_pago}}`,
  },
  {
    kind: "DUE_REMINDER",
    name: "Cuota vencida",
    days: 3,
    subject: "Tu cuota está vencida",
    body: `Hola {{nombre}}:

Tu cuota de {{plan}} venció el {{vencimiento}}. Te esperamos para que vuelvas a entrenar.
{{#link_pago}}
Podés renovarla online ({{monto}}):

{{link_pago}}
{{/link_pago}}`,
  },
  {
    kind: "TRIAL_BOOKED",
    name: "Clase de prueba agendada",
    subject: "Tu clase de prueba en {{academia}}",
    body: `Hola {{nombre}}:

¡Te esperamos para tu clase de prueba! {{clase_prueba}}.

Traé ropa cómoda y una botella de agua. Llegá unos minutos antes para conocer el lugar.
{{#direccion}}
Estamos en {{direccion}}.
{{/direccion}}
{{#whatsapp}}
Si no podés venir, avisanos por WhatsApp al {{whatsapp}}.
{{/whatsapp}}`,
  },
  {
    kind: "TRIAL_FOLLOWUP",
    name: "Seguimiento de la clase de prueba",
    days: 2,
    subject: "¿Qué te pareció la clase, {{nombre}}?",
    body: `Hola {{nombre}}:

Gracias por venir a probar {{academia}}. ¿Qué te pareció la clase?

Si querés seguir entrenando, pasá por recepción o respondé este correo y te contamos los planes. ¡Te esperamos!`,
  },
  {
    kind: "INACTIVITY",
    name: "7 días sin venir",
    days: 7,
    subject: "¡Te extrañamos, {{nombre}}!",
    body: `Hola {{nombre}}:

Hace {{dias_sin_venir}} días que no te vemos por {{academia}}. ¿Todo bien?

Tu cuota está vigente hasta el {{vencimiento}}: aprovechala. ¡Te esperamos en la próxima clase!`,
  },
];

/** Tipos que tienen una sola plantilla y siempre tienen que existir. */
export const EVENT_KINDS: EmailKind[] = [
  "WELCOME",
  "PAYMENT_RECEIVED",
  "QR_CARD",
  "PAYMENT_LINK",
  "TRIAL_BOOKED",
  "TRIAL_FOLLOWUP",
];

/**
 * Crea las plantillas base la primera vez. Después sólo repone las de evento
 * que falten (las automáticas se pueden borrar a propósito). Idempotente.
 */
export async function ensureEmailTemplates(gymId: string) {
  const existing = await prisma.emailTemplate.findMany({ where: { gymId }, select: { kind: true } });
  const kinds = new Set(existing.map((t) => t.kind));
  const missing = DEFAULT_TEMPLATES.filter((t) =>
    existing.length === 0 ? true : EVENT_KINDS.includes(t.kind) && !kinds.has(t.kind),
  );
  if (!missing.length) return;
  await prisma.emailTemplate.createMany({
    data: missing.map((t) => ({
      gymId,
      kind: t.kind,
      name: t.name,
      subject: t.subject,
      body: t.body,
      days: t.days ?? null,
      enabled: t.enabled ?? true,
    })),
  });
}

export async function eventTemplate(gymId: string, kind: EmailKind) {
  await ensureEmailTemplates(gymId);
  return prisma.emailTemplate.findFirst({ where: { gymId, kind }, orderBy: { createdAt: "asc" } });
}

// ------------------------------------------------------------------- Datos

/** Datos de la academia comunes a todos los correos. */
export function gymVars(gym: Gym): EmailVars {
  return {
    academia: gym.name,
    whatsapp: gym.whatsapp ?? undefined,
    direccion: gym.address ?? undefined,
  };
}

/** Dirección a la que se escribe: la del alumno o, si no tiene, la del tutor. */
export function recipientOf(member: { email: string | null; guardianEmail?: string | null }) {
  return member.email?.trim() || member.guardianEmail?.trim() || null;
}

// ------------------------------------------------------------------- Envío

type Attachment = { filename: string; content: Buffer };

export type SendInput = {
  gym: Gym;
  kind: EmailKind;
  to: string;
  subject: string;
  html: string;
  text: string;
  memberId?: string | null;
  leadId?: string | null;
  templateId?: string | null;
  dedupeKey?: string | null;
  createdById?: string | null;
  attachments?: Attachment[];
  unsubscribeUrl?: string;
};

export type SendResult = "sent" | "simulated" | "failed" | "duplicate";

async function postResend(payload: unknown, path = "/emails") {
  const res = await fetch(`https://api.resend.com${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const msg = typeof data.message === "string" ? data.message : `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data;
}

function fromAddress(gym: Gym) {
  const from = senderAddress()!;
  // Puede ser sólo la dirección: se le antepone el nombre de la academia.
  return from.includes("<") ? from : `"${gym.name.replace(/"/g, "")}" <${from}>`;
}

// ------------------------------------------------------------ SMTP (Gmail)

const QR_FILENAME = "carnet-qr.png";
const QR_CID = "carnet-qr";

let transporter: Transporter | null = null;

function smtp(): Transporter {
  if (transporter) return transporter;
  const env = process.env;
  transporter =
    emailProvider() === "gmail"
      ? createTransport({
          service: "gmail",
          // La contraseña de aplicación de Google viene en grupos con espacios.
          auth: { user: env.GMAIL_USER!, pass: env.GMAIL_APP_PASSWORD!.replace(/\s+/g, "") },
          pool: true,
          maxConnections: 3,
        })
      : createTransport({
          host: env.SMTP_HOST!,
          port: Number(env.SMTP_PORT || 587),
          secure: Number(env.SMTP_PORT) === 465,
          auth: { user: env.SMTP_USER!, pass: env.SMTP_PASS! },
          pool: true,
          maxConnections: 3,
        });
  return transporter;
}

type OutgoingMail = {
  gym: Gym;
  to: string;
  subject: string;
  html: string;
  text?: string;
  attachments?: Attachment[];
  unsubscribeUrl?: string;
};

/** Entrega un correo por el proveedor configurado. Devuelve su id, si lo da. */
async function deliver(mail: OutgoingMail): Promise<string | null> {
  if (emailProvider() === "resend") {
    const data = await postResend({
      from: fromAddress(mail.gym),
      to: [mail.to],
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      ...(mail.gym.email ? { reply_to: mail.gym.email } : {}),
      ...(mail.attachments?.length
        ? {
            attachments: mail.attachments.map((a) => ({
              filename: a.filename,
              content: a.content.toString("base64"),
            })),
          }
        : {}),
      ...(mail.unsubscribeUrl ? { headers: { "List-Unsubscribe": `<${mail.unsubscribeUrl}>` } } : {}),
    });
    return typeof data.id === "string" ? data.id : null;
  }

  // El QR va dentro del correo y no como imagen externa: se ve aunque el
  // cliente bloquee imágenes y no suma un link a otro dominio (spam).
  const qr = mail.attachments?.find((a) => a.filename === QR_FILENAME);
  const html = qr ? mail.html.replace(/src="[^"]*\/qr\/[^"]+"/g, `src="cid:${QR_CID}"`) : mail.html;

  const info = await smtp().sendMail({
    from: fromAddress(mail.gym),
    to: mail.to,
    subject: mail.subject,
    html,
    text: mail.text,
    // Por Gmail se responde a la misma cuenta que envía: pedir la respuesta en
    // otro dominio es una señal de spam.
    ...(mail.gym.email && emailProvider() !== "gmail" ? { replyTo: mail.gym.email } : {}),
    attachments: mail.attachments?.map((a) => ({
      filename: a.filename,
      content: a.content,
      ...(a === qr && html !== mail.html ? { cid: QR_CID } : {}),
    })),
    ...(mail.unsubscribeUrl ? { headers: { "List-Unsubscribe": `<${mail.unsubscribeUrl}>` } } : {}),
  });
  return info.messageId ?? null;
}

/**
 * Pausa entre correos de un envío múltiple. Muchos correos casi iguales en
 * pocos segundos desde una cuenta de Gmail pueden terminar descartados sin
 * rebote. Resend está hecho para eso: no hace falta esperar.
 */
export async function pauseBetweenEmails(ms: number) {
  if (emailMode() !== "live" || emailProvider() === "resend") return;
  await new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Registra y envía un correo. Si `dedupeKey` ya se usó, no se manda de nuevo
 * (el registro se crea antes de enviar, así dos procesos a la vez no duplican).
 */
export async function sendEmail(input: SendInput, retry = true): Promise<SendResult> {
  let log;
  try {
    log = await prisma.emailLog.create({
      data: {
        gymId: input.gym.id,
        memberId: input.memberId ?? null,
        leadId: input.leadId ?? null,
        templateId: input.templateId ?? null,
        kind: input.kind,
        to: input.to,
        subject: input.subject,
        html: input.html,
        dedupeKey: input.dedupeKey ?? null,
        createdById: input.createdById ?? null,
      },
    });
  } catch (e) {
    if ((e as Prisma.PrismaClientKnownRequestError).code !== "P2002") throw e;
    // Un aviso que sólo se "envió" en modo prueba no cuenta como enviado una
    // vez que el proveedor está configurado: se libera y sale de verdad.
    if (retry && emailMode() === "live" && input.dedupeKey) {
      const freed = await prisma.emailLog.updateMany({
        where: { gymId: input.gym.id, dedupeKey: input.dedupeKey, status: "SIMULATED" },
        data: { dedupeKey: null },
      });
      if (freed.count) return sendEmail(input, false);
    }
    return "duplicate";
  }

  if (emailMode() === "simulated") {
    await prisma.emailLog.update({ where: { id: log.id }, data: { status: "SIMULATED" } });
    return "simulated";
  }

  try {
    const providerId = await deliver(input);
    await prisma.emailLog.update({
      where: { id: log.id },
      data: { status: "SENT", providerId },
    });
    return "sent";
  } catch (e) {
    // Se libera la clave para que el próximo intento lo vuelva a probar.
    await prisma.emailLog.update({
      where: { id: log.id },
      data: {
        status: "FAILED",
        error: e instanceof Error ? e.message.slice(0, 500) : "Error desconocido",
        dedupeKey: null,
      },
    });
    return "failed";
  }
}

/** Arma y envía un correo a partir de una plantilla y los datos del alumno. */
export async function sendTemplate(opts: {
  gym: Gym;
  template: { id: string; kind: EmailKind; subject: string; body: string };
  member: { id: string; qrToken: string; email: string | null; guardianEmail?: string | null };
  vars: EmailVars;
  dedupeKey?: string | null;
  createdById?: string | null;
  to?: string;
}): Promise<SendResult | "no-email"> {
  const to = opts.to ?? recipientOf(opts.member);
  if (!to) return "no-email";

  const usesQr = /\{\{\s*qr\s*\}\}/.test(opts.template.body);
  const vars: EmailVars = { ...gymVars(opts.gym), ...opts.vars, ...(usesQr ? { qr: "QR" } : {}) };
  const qrSrc = usesQr ? `${appUrl()}/qr/${opts.member.qrToken}` : null;

  return sendEmail({
    gym: opts.gym,
    kind: opts.template.kind,
    to,
    subject: renderText(opts.template.subject, vars),
    html: renderHtml(opts.template.body, vars, { qrSrc, gymName: opts.gym.name }),
    text: renderText(opts.template.body, vars),
    memberId: opts.member.id,
    templateId: opts.template.id,
    dedupeKey: opts.dedupeKey,
    createdById: opts.createdById,
    attachments: usesQr
      ? [{ filename: QR_FILENAME, content: await memberQrPng(opts.member.qrToken) }]
      : undefined,
  });
}

/**
 * Promociones: un correo por alumno, cada uno con su link de baja. Con Resend
 * se mandan de a 100 por llamada (API batch); por Gmail, de a cinco a la vez.
 */
export async function sendBulk(opts: {
  gym: Gym;
  subject: string;
  body: string;
  recipients: { id: string; firstName: string; lastName: string; email: string }[];
  createdById: string;
}) {
  const result = { sent: 0, simulated: 0, failed: 0 };
  const base = gymVars(opts.gym);

  const prepared = opts.recipients.map((m) => {
    const vars: EmailVars = {
      ...base,
      nombre: m.firstName,
      apellido: m.lastName,
      nombre_completo: `${m.firstName} ${m.lastName}`,
    };
    const unsubscribeUrl = `${appUrl()}/baja/${unsubscribeToken(m.id)}`;
    return {
      member: m,
      subject: renderText(opts.subject, vars),
      text: `${renderText(opts.body, vars)}\n\nPara no recibir más promociones: ${unsubscribeUrl}`,
      html: renderHtml(opts.body, vars, {
        gymName: opts.gym.name,
        footerExtra: `¿No querés recibir más promociones? <a href="${unsubscribeUrl}" style="color:#71717a">Darme de baja</a>. Los avisos de tu cuota siguen llegando.`,
      }),
      unsubscribeUrl,
    };
  });

  for (let i = 0; i < prepared.length; i += 100) {
    const chunk = prepared.slice(i, i + 100);
    const logs = await prisma.$transaction(
      chunk.map((p) =>
        prisma.emailLog.create({
          data: {
            gymId: opts.gym.id,
            memberId: p.member.id,
            kind: "PROMOTION",
            to: p.member.email,
            subject: p.subject,
            html: p.html,
            createdById: opts.createdById,
            status: emailMode() === "simulated" ? "SIMULATED" : "QUEUED",
          },
        }),
      ),
    );

    if (emailMode() === "simulated") {
      result.simulated += chunk.length;
      continue;
    }

    // Gmail / SMTP no tienen envío en lote: de a uno, varios a la vez.
    if (emailProvider() !== "resend") {
      for (let j = 0; j < chunk.length; j += 5) {
        await Promise.all(
          chunk.slice(j, j + 5).map(async (p, k) => {
            const log = logs[j + k];
            try {
              const providerId = await deliver({
                gym: opts.gym,
                to: p.member.email,
                subject: p.subject,
                html: p.html,
                text: p.text,
                unsubscribeUrl: p.unsubscribeUrl,
              });
              await prisma.emailLog.update({ where: { id: log.id }, data: { status: "SENT", providerId } });
              result.sent++;
            } catch (e) {
              await prisma.emailLog.update({
                where: { id: log.id },
                data: { status: "FAILED", error: e instanceof Error ? e.message.slice(0, 500) : "Error" },
              });
              result.failed++;
            }
          }),
        );
      }
      continue;
    }

    try {
      const data = await postResend(
        chunk.map((p) => ({
          from: fromAddress(opts.gym),
          to: [p.member.email],
          subject: p.subject,
          html: p.html,
          text: p.text,
          headers: { "List-Unsubscribe": `<${p.unsubscribeUrl}>` },
          ...(opts.gym.email ? { reply_to: opts.gym.email } : {}),
        })),
        "/emails/batch",
      );
      const ids = Array.isArray(data.data) ? (data.data as { id?: string }[]) : [];
      await prisma.$transaction(
        logs.map((log, idx) =>
          prisma.emailLog.update({
            where: { id: log.id },
            data: { status: "SENT", providerId: ids[idx]?.id ?? null },
          }),
        ),
      );
      result.sent += chunk.length;
    } catch (e) {
      await prisma.emailLog.updateMany({
        where: { id: { in: logs.map((l) => l.id) } },
        data: { status: "FAILED", error: e instanceof Error ? e.message.slice(0, 500) : "Error" },
      });
      result.failed += chunk.length;
    }
  }
  return result;
}
