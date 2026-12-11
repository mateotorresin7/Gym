export type ActionState = {
  ok?: boolean;
  error?: string;
  message?: string;
};

export const idle: ActionState = {};

export function fail(error: string): ActionState {
  return { ok: false, error };
}

export function done(message: string): ActionState {
  return { ok: true, message };
}

/** Lee un campo de texto de un FormData. */
export function str(form: FormData, key: string): string {
  const value = form.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export function optStr(form: FormData, key: string): string | null {
  const value = str(form, key);
  return value === "" ? null : value;
}

export function num(form: FormData, key: string, fallback = 0): number {
  let raw = str(form, key).replace(/[$\s]/g, "");
  // "15.000" o "15.000,50" (miles con punto, como se escribe en Argentina).
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(raw)) raw = raw.replace(/\./g, "");
  const value = Number(raw.replace(",", "."));
  return Number.isFinite(value) ? value : fallback;
}

export function bool(form: FormData, key: string): boolean {
  return form.get(key) === "on" || form.get(key) === "true";
}

export function date(form: FormData, key: string): Date | null {
  const value = str(form, key);
  if (!value) return null;
  // Las fechas de <input type="date"> se interpretan al mediodía para evitar
  // que el desfase de zona horaria las corra un día.
  const d = new Date(value.length === 10 ? `${value}T12:00:00` : value);
  return Number.isNaN(d.getTime()) ? null : d;
}
