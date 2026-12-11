-- CreateEnum
CREATE TYPE "TeacherPayScheme" AS ENUM ('NONE', 'PER_CLASS', 'MONTHLY', 'PER_ATTENDANCE');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "bankAlias" TEXT,
ADD COLUMN     "canLogin" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "dni" TEXT,
ADD COLUMN     "payRate" DECIMAL(12,2),
ADD COLUMN     "payScheme" "TeacherPayScheme" NOT NULL DEFAULT 'NONE',
ADD COLUMN     "teacherNotes" TEXT;

-- CreateTable
CREATE TABLE "TeacherPayout" (
    "id" TEXT NOT NULL,
    "gymId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "scheme" "TeacherPayScheme" NOT NULL,
    "rate" DECIMAL(12,2) NOT NULL,
    "classes" INTEGER NOT NULL,
    "attendances" INTEGER NOT NULL,
    "computed" DECIMAL(12,2) NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "notes" TEXT,
    "expenseId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeacherPayout_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_TeacherDisciplines" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_TeacherDisciplines_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE UNIQUE INDEX "TeacherPayout_expenseId_key" ON "TeacherPayout"("expenseId");

-- CreateIndex
CREATE INDEX "TeacherPayout_gymId_period_idx" ON "TeacherPayout"("gymId", "period");

-- CreateIndex
CREATE UNIQUE INDEX "TeacherPayout_userId_period_key" ON "TeacherPayout"("userId", "period");

-- CreateIndex
CREATE INDEX "_TeacherDisciplines_B_index" ON "_TeacherDisciplines"("B");

-- AddForeignKey
ALTER TABLE "TeacherPayout" ADD CONSTRAINT "TeacherPayout_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "Gym"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeacherPayout" ADD CONSTRAINT "TeacherPayout_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeacherPayout" ADD CONSTRAINT "TeacherPayout_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "Expense"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_TeacherDisciplines" ADD CONSTRAINT "_TeacherDisciplines_A_fkey" FOREIGN KEY ("A") REFERENCES "Discipline"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_TeacherDisciplines" ADD CONSTRAINT "_TeacherDisciplines_B_fkey" FOREIGN KEY ("B") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Cada profesor queda asociado a las disciplinas de las clases que ya tiene asignadas.
INSERT INTO "_TeacherDisciplines" ("A", "B")
SELECT DISTINCT "disciplineId", "trainerId" FROM "GymClass" WHERE "trainerId" IS NOT NULL
ON CONFLICT DO NOTHING;
