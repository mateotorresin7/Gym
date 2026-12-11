-- CreateEnum
CREATE TYPE "PlanKind" AS ENUM ('FREE_PASS', 'SINGLE_DISCIPLINE');

-- AlterEnum
ALTER TYPE "CheckInMethod" ADD VALUE 'QR_KIOSK';

-- AlterTable
ALTER TABLE "Attendance" ADD COLUMN     "disciplineId" TEXT,
ADD COLUMN     "planName" TEXT;

-- AlterTable
ALTER TABLE "Gym" ADD COLUMN     "allowOverdueCheckIn" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "GymClass" DROP COLUMN "discipline",
ADD COLUMN     "disciplineId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "Member" ADD COLUMN     "qrToken" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "Membership" ADD COLUMN     "disciplineId" TEXT,
ADD COLUMN     "discountAmount" DECIMAL(12,2),
ADD COLUMN     "discountReason" TEXT;

-- AlterTable
ALTER TABLE "Plan" ADD COLUMN     "kind" "PlanKind" NOT NULL DEFAULT 'SINGLE_DISCIPLINE';

-- CreateTable
CREATE TABLE "Discipline" (
    "id" TEXT NOT NULL,
    "gymId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#e11d48',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Discipline_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DisciplineRank" (
    "id" TEXT NOT NULL,
    "gymId" TEXT NOT NULL,
    "disciplineId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DisciplineRank_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Graduation" (
    "id" TEXT NOT NULL,
    "gymId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "disciplineId" TEXT NOT NULL,
    "rankId" TEXT NOT NULL,
    "stripes" INTEGER,
    "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "grantedById" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Graduation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Discipline_gymId_active_idx" ON "Discipline"("gymId", "active");

-- CreateIndex
CREATE UNIQUE INDEX "Discipline_gymId_name_key" ON "Discipline"("gymId", "name");

-- CreateIndex
CREATE INDEX "DisciplineRank_gymId_disciplineId_sortOrder_idx" ON "DisciplineRank"("gymId", "disciplineId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "DisciplineRank_disciplineId_name_key" ON "DisciplineRank"("disciplineId", "name");

-- CreateIndex
CREATE INDEX "Graduation_memberId_disciplineId_grantedAt_idx" ON "Graduation"("memberId", "disciplineId", "grantedAt");

-- CreateIndex
CREATE INDEX "Graduation_gymId_disciplineId_idx" ON "Graduation"("gymId", "disciplineId");

-- CreateIndex
CREATE INDEX "Attendance_gymId_disciplineId_checkedInAt_idx" ON "Attendance"("gymId", "disciplineId", "checkedInAt");

-- CreateIndex
CREATE UNIQUE INDEX "Member_qrToken_key" ON "Member"("qrToken");

-- AddForeignKey
ALTER TABLE "Discipline" ADD CONSTRAINT "Discipline_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "Gym"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_disciplineId_fkey" FOREIGN KEY ("disciplineId") REFERENCES "Discipline"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GymClass" ADD CONSTRAINT "GymClass_disciplineId_fkey" FOREIGN KEY ("disciplineId") REFERENCES "Discipline"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_disciplineId_fkey" FOREIGN KEY ("disciplineId") REFERENCES "Discipline"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DisciplineRank" ADD CONSTRAINT "DisciplineRank_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "Gym"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DisciplineRank" ADD CONSTRAINT "DisciplineRank_disciplineId_fkey" FOREIGN KEY ("disciplineId") REFERENCES "Discipline"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Graduation" ADD CONSTRAINT "Graduation_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "Gym"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Graduation" ADD CONSTRAINT "Graduation_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Graduation" ADD CONSTRAINT "Graduation_disciplineId_fkey" FOREIGN KEY ("disciplineId") REFERENCES "Discipline"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Graduation" ADD CONSTRAINT "Graduation_rankId_fkey" FOREIGN KEY ("rankId") REFERENCES "DisciplineRank"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Graduation" ADD CONSTRAINT "Graduation_grantedById_fkey" FOREIGN KEY ("grantedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

