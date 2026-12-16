-- Alumnos traídos del sistema anterior sin DNI: se completa después.
-- El índice único (gymId, dni) admite varios NULL.
ALTER TABLE "Member" ALTER COLUMN "dni" DROP NOT NULL;
