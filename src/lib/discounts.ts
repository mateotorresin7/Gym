/** Descuentos manuales. Sin dependencias del servidor: el formulario los usa para el total en vivo. */

export type Discount = { percent: number; amount: number; reason: string | null };

export const FRIEND_DISCOUNT: Record<string, { percent: number; label: string }> = {
  FRIEND_1: { percent: 50, label: "Trajo 1 amigo" },
  FRIEND_2: { percent: 100, label: "Trajo 2 amigos" },
};

/** Importe que descuenta sobre un precio, nunca más que el precio. */
export function discountValue(price: number, d: Pick<Discount, "percent" | "amount">): number {
  const off = d.percent > 0 ? (price * Math.min(d.percent, 100)) / 100 : Math.max(d.amount, 0);
  return Math.round(Math.min(off, price) * 100) / 100;
}
