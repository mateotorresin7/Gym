-- Descuento sobre un cargo: "amount" queda ya descontado, igual que en las cuotas.
ALTER TABLE "Charge" ADD COLUMN "discountAmount" DECIMAL(12,2),
ADD COLUMN "discountReason" TEXT;
