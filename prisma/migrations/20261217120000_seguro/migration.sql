-- Seguro de los alumnos (ECCO): independiente de las cuotas.
CREATE TABLE "Insurance" (
    "id" TEXT NOT NULL,
    "gymId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "paidAt" TIMESTAMP(3) NOT NULL,
    "paymentId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Insurance_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Insurance_paymentId_key" ON "Insurance"("paymentId");
CREATE INDEX "Insurance_gymId_endDate_idx" ON "Insurance"("gymId", "endDate");
CREATE INDEX "Insurance_memberId_endDate_idx" ON "Insurance"("memberId", "endDate");

ALTER TABLE "Insurance" ADD CONSTRAINT "Insurance_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "Gym"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Insurance" ADD CONSTRAINT "Insurance_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Insurance" ADD CONSTRAINT "Insurance_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
