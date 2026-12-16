import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export const TIMEZONE = "America/Argentina/Buenos_Aires";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Formatea importes en pesos. Acepta Decimal de Prisma, number o string. */
export function formatMoney(value: unknown): string {
  const n = toNumber(value);
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0,
  }).format(n);
}

export function toNumber(value: unknown): number {
  if (value === null || value === undefined) return 0;
  if (typeof value === "number") return value;
  return Number(value.toString());
}

const dateFmt = new Intl.DateTimeFormat("es-AR", {
  timeZone: TIMEZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const longDateFmt = new Intl.DateTimeFormat("es-AR", {
  timeZone: TIMEZONE,
  weekday: "long",
  day: "numeric",
  month: "long",
});

const timeFmt = new Intl.DateTimeFormat("es-AR", {
  timeZone: TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const weekdayFmt = new Intl.DateTimeFormat("es-AR", {
  timeZone: TIMEZONE,
  weekday: "short",
});

export const formatDate = (d: Date | string) => dateFmt.format(new Date(d));
export const formatLongDate = (d: Date | string) => longDateFmt.format(new Date(d));
export const formatTime = (d: Date | string) => timeFmt.format(new Date(d));
export const formatWeekday = (d: Date | string) => weekdayFmt.format(new Date(d));
export const formatDateTime = (d: Date | string) =>
  `${formatDate(d)} ${formatTime(d)}`;

/** Fecha en formato YYYY-MM-DD según la zona horaria del gimnasio (para <input type="date">). */
export function toDateInput(d: Date | string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(d));
  return parts;
}

/** Diferencia en días calendario entre hoy y una fecha (negativo = ya pasó). */
export function daysUntil(date: Date | string): number {
  const target = new Date(date);
  const now = new Date();
  const ms = target.getTime() - now.getTime();
  return Math.ceil(ms / (1000 * 60 * 60 * 24));
}

export function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

/** Normaliza un DNI: deja solo dígitos. */
export function normalizeDni(dni: string): string {
  return dni.replace(/\D/g, "");
}

/** "DNI 30123456", o "DNI pendiente" si el alumno todavía no lo tiene cargado. */
export function dniText(dni: string | null): string {
  return `DNI ${dni || "pendiente"}`;
}

export function initials(first: string, last: string): string {
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}

export function fullName(p: { firstName: string; lastName: string }): string {
  return `${p.lastName}, ${p.firstName}`;
}

export function slugify(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * Suma meses calendario: el 15/01 + 1 mes = 15/02. Si el día no existe en el
 * mes destino (31/01 + 1), cae en el último día de ese mes (28 o 29/02).
 */
export function addMonths(date: Date, months: number): Date {
  const d = new Date(date);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, lastDay));
  return d;
}

/** Edad cumplida a hoy. */
export function ageFrom(birthDate: Date | string, today = new Date()): number {
  const b = new Date(birthDate);
  let age = today.getFullYear() - b.getFullYear();
  const m = today.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < b.getDate())) age--;
  return age;
}

export const ADULT_AGE = 18;

export function isMinor(birthDate: Date | string | null | undefined): boolean {
  if (!birthDate) return false;
  const d = new Date(birthDate);
  if (Number.isNaN(d.getTime())) return false;
  return ageFrom(d) < ADULT_AGE;
}

/** Mes en formato "AAAA-MM" (períodos de gastos recurrentes y filtros). */
export function periodOf(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function parsePeriod(period: string | undefined | null): { start: Date; end: Date } | null {
  const m = /^(\d{4})-(\d{2})$/.exec(period ?? "");
  if (!m) return null;
  const start = new Date(Number(m[1]), Number(m[2]) - 1, 1);
  const end = new Date(Number(m[1]), Number(m[2]), 1);
  return { start, end };
}

const monthFmt = new Intl.DateTimeFormat("es-AR", { month: "long", year: "numeric" });
export const formatMonth = (d: Date) => monthFmt.format(d);

/**
 * Días calendario (en la zona horaria del gimnasio) entre hoy y una fecha:
 * 0 = hoy, 1 = mañana, -3 = hace tres días. Para mostrar, no depende de la hora.
 */
export function calendarDaysUntil(date: Date | string, today: Date = new Date()): number {
  const a = Date.parse(`${toDateInput(today)}T00:00:00Z`);
  const b = Date.parse(`${toDateInput(date)}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

/** "Faltan 12 días", "Vence mañana", "Vence hoy", "Vencida hace 3 días". */
export function dueLabel(days: number): string {
  if (days > 1) return `Faltan ${days} días`;
  if (days === 1) return "Vence mañana";
  if (days === 0) return "Vence hoy";
  return days === -1 ? "Vencida hace 1 día" : `Vencida hace ${Math.abs(days)} días`;
}

/**
 * Link de WhatsApp (wa.me) a un teléfono argentino cargado de cualquier forma:
 * "011 15-4103-4568", "+54 11 41034568", "1141034568"… Sin teléfono, abre
 * WhatsApp para elegir el contacto.
 */
export function whatsappUrl(phone: string | null | undefined, text: string): string {
  let digits = (phone ?? "").replace(/\D/g, "");
  if (digits) {
    if (digits.startsWith("00")) digits = digits.slice(2);
    if (digits.startsWith("54")) digits = digits.slice(2);
    if (digits.startsWith("9")) digits = digits.slice(1);
    if (digits.startsWith("0")) digits = digits.slice(1);
    // Celular con el "15" después de la característica (11 15 4103 4568).
    const m = digits.match(/^(\d{2,4})15(\d{6,8})$/);
    if (m && m[1].length + m[2].length === 10) digits = m[1] + m[2];
    digits = `549${digits}`;
  }
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
