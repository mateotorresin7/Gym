-- Desde cuándo se debe un cargo, si no coincide con su fecha de carga.
ALTER TABLE "Charge" ADD COLUMN "dueSince" TIMESTAMP(3);
