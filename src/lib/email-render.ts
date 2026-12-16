/**
 * Plantillas de correo: texto simple con datos automáticos.
 *
 * - `{{nombre}}` se reemplaza por el dato (escapado en HTML).
 * - `{{#link_pago}} … {{/link_pago}}` sólo aparece si el dato existe.
 * - `{{^link_pago}} … {{/link_pago}}` sólo aparece si el dato NO existe.
 * - `{{qr}}` inserta la imagen del carnet y `{{link_pago}}` un botón de pago.
 *
 * Sin dependencias de servidor: el editor del panel lo usa para la vista previa.
 */

export type EmailVars = Partial<Record<EmailVar, string>>;

export const EMAIL_VARS = {
  nombre: "Nombre del alumno",
  apellido: "Apellido",
  nombre_completo: "Nombre y apellido",
  dni: "DNI",
  academia: "Nombre de la academia",
  plan: "Plan y disciplinas",
  vencimiento: "Fecha de vencimiento de la cuota",
  dias: "Días que faltan o que pasaron desde el vencimiento",
  dias_sin_venir: "Días sin asistir",
  clase_prueba: "Clase de prueba (día, hora y clase)",
  monto: "Importe (cuota, pago o link)",
  deuda: "Saldo pendiente del alumno",
  fecha_pago: "Fecha del pago",
  medio_pago: "Medio de pago",
  link_pago: "Botón para pagar online con Mercado Pago",
  qr: "Imagen del carnet QR",
  whatsapp: "WhatsApp de la academia",
  direccion: "Dirección de la academia",
} as const;

export type EmailVar = keyof typeof EMAIL_VARS;

/** Datos de ejemplo para la vista previa del editor. */
export const SAMPLE_VARS: EmailVars = {
  nombre: "Lucía",
  apellido: "Gómez",
  nombre_completo: "Lucía Gómez",
  dni: "40123456",
  academia: "Warriors Chess",
  plan: "Plan 2 modalidades — Boxeo + MMA",
  vencimiento: "15/12/2026",
  dias: "3",
  dias_sin_venir: "7",
  clase_prueba: "Martes 15/12 a las 19:00, Boxeo — Técnica y guanteo",
  monto: "$ 45.000",
  deuda: "$ 15.000",
  fecha_pago: "10/12/2026",
  medio_pago: "Mercado Pago",
  link_pago: "https://ejemplo.com/pagar/abc",
  qr: "QR",
  whatsapp: "+54 9 11 5555-5555",
  direccion: "Av. Siempreviva 742",
};

const escapeHtml = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** Resuelve las secciones condicionales {{#x}}…{{/x}} y {{^x}}…{{/x}}. */
function sections(text: string, vars: EmailVars): string {
  return text.replace(
    /\{\{([#^])\s*([a-z_]+)\s*\}\}([\s\S]*?)\{\{\/\s*\2\s*\}\}/g,
    (_m, mode: string, key: string, inner: string) => {
      const present = Boolean(vars[key as EmailVar]);
      return (mode === "#") === present ? inner : "";
    },
  );
}

/** Asunto o texto plano: reemplazo directo, sin HTML. */
export function renderText(text: string, vars: EmailVars): string {
  return sections(text, vars)
    .replace(/\{\{\s*qr\s*\}\}/g, vars.qr ? "(tu carnet QR va adjunto)" : "")
    .replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (_m, key: string) => vars[key as EmailVar] ?? "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const BRAND = "#e11d48";

/**
 * Cuerpo HTML del correo. `qrSrc` es la URL de la imagen del carnet (si el
 * correo la lleva); `footerExtra` agrega, por ejemplo, el link de baja.
 */
export function renderHtml(
  body: string,
  vars: EmailVars,
  opts: { qrSrc?: string | null; footerExtra?: string; gymName?: string } = {},
): string {
  const resolved = sections(body, vars).replace(/\n{3,}/g, "\n\n").trim();

  const paragraphs = resolved.split(/\n\s*\n/).map((block) => {
    let html = escapeHtml(block).replace(/\n/g, "<br>");

    html = html.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (_m, key: string) => {
      const value = vars[key as EmailVar];
      if (key === "qr") {
        return opts.qrSrc
          ? `<img src="${escapeHtml(opts.qrSrc)}" alt="Carnet QR" width="200" height="200" style="display:block;margin:8px auto;border:8px solid #fff;border-radius:12px;background:#fff">`
          : "";
      }
      if (key === "link_pago") {
        return value
          ? `<a href="${escapeHtml(value)}" style="display:inline-block;background:${BRAND};color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:10px">Pagar online</a>`
          : "";
      }
      return value ? escapeHtml(value) : "";
    });

    // Links sueltos escritos en el texto.
    html = html.replace(
      /(^|[\s(])(https?:\/\/[^\s<]+)/g,
      (_m, pre: string, url: string) => `${pre}<a href="${url}" style="color:${BRAND}">${url}</a>`,
    );
    return `<p style="margin:0 0 16px;line-height:1.55">${html}</p>`;
  });

  const gymName = escapeHtml(opts.gymName ?? vars.academia ?? "");
  const contact = [vars.direccion, vars.whatsapp && `WhatsApp ${vars.whatsapp}`]
    .filter(Boolean)
    .map((v) => escapeHtml(v!))
    .join(" · ");

  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#18181b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:16px;overflow:hidden">
<tr><td style="background:#0b0b0e;padding:20px 28px;color:#fff;font-size:18px;font-weight:900;letter-spacing:.06em;text-transform:uppercase">${gymName}</td></tr>
<tr><td style="padding:28px;font-size:15px">${paragraphs.join("\n")}</td></tr>
<tr><td style="padding:16px 28px;background:#fafafa;color:#71717a;font-size:12px;line-height:1.5">${contact}${opts.footerExtra ? `<br>${opts.footerExtra}` : ""}</td></tr>
</table></td></tr></table></body></html>`;
}

/** Explica cuándo sale un aviso automático, para listarlo en el panel. */
export function timingLabel(kind: string, days: number | null | undefined): string {
  const d = days ?? 0;
  if (kind === "INACTIVITY") return `A los ${d} día${d === 1 ? "" : "s"} sin asistir`;
  if (kind !== "DUE_REMINDER") return "Al ocurrir el evento";
  if (d < 0) return `${-d} día${d === -1 ? "" : "s"} antes del vencimiento`;
  if (d === 0) return "El día del vencimiento";
  return `${d} día${d === 1 ? "" : "s"} después de vencida`;
}

/** Agrega un párrafo después del saludo (el primer párrafo) de una plantilla. */
export function withIntro(body: string, intro?: string): string {
  const text = intro?.trim();
  if (!text) return body;
  const [greeting, ...rest] = body.split("\n\n");
  return [greeting, text, ...rest].join("\n\n");
}
