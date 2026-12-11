-- CreateEnum
CREATE TYPE "PromotionKind" AS ENUM ('PERCENT', 'FIXED', 'BUY_X_PAY_Y');

-- CreateEnum
CREATE TYPE "PromotionAudience" AS ENUM ('ALL', 'REFERRED', 'REFERRER', 'FAMILY', 'SELECTED');

-- AlterTable
ALTER TABLE "Membership" ADD COLUMN     "promotionId" TEXT,
ADD COLUMN     "promotionReferralId" TEXT;

-- CreateTable
CREATE TABLE "MemberLeave" (
    "id" TEXT NOT NULL,
    "gymId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reason" TEXT NOT NULL,
    "notes" TEXT,
    "endedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MemberLeave_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Promotion" (
    "id" TEXT NOT NULL,
    "gymId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "kind" "PromotionKind" NOT NULL DEFAULT 'PERCENT',
    "value" DECIMAL(12,2),
    "buyQty" INTEGER,
    "payQty" INTEGER,
    "audience" "PromotionAudience" NOT NULL DEFAULT 'ALL',
    "validFrom" TIMESTAMP(3),
    "validUntil" TIMESTAMP(3),
    "firstQuotaOnly" BOOLEAN NOT NULL DEFAULT false,
    "oncePerMember" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Promotion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_PromotionMembers" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_PromotionMembers_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateTable
CREATE TABLE "_PromotionPlans" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_PromotionPlans_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "MemberLeave_gymId_startedAt_idx" ON "MemberLeave"("gymId", "startedAt");

-- CreateIndex
CREATE INDEX "MemberLeave_memberId_startedAt_idx" ON "MemberLeave"("memberId", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Promotion_gymId_name_key" ON "Promotion"("gymId", "name");

-- CreateIndex
CREATE INDEX "_PromotionMembers_B_index" ON "_PromotionMembers"("B");

-- CreateIndex
CREATE INDEX "_PromotionPlans_B_index" ON "_PromotionPlans"("B");

-- CreateIndex
CREATE UNIQUE INDEX "Membership_promotionId_promotionReferralId_key" ON "Membership"("promotionId", "promotionReferralId");

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_promotionId_fkey" FOREIGN KEY ("promotionId") REFERENCES "Promotion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_promotionReferralId_fkey" FOREIGN KEY ("promotionReferralId") REFERENCES "Member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberLeave" ADD CONSTRAINT "MemberLeave_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "Gym"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberLeave" ADD CONSTRAINT "MemberLeave_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Promotion" ADD CONSTRAINT "Promotion_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "Gym"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_PromotionMembers" ADD CONSTRAINT "_PromotionMembers_A_fkey" FOREIGN KEY ("A") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_PromotionMembers" ADD CONSTRAINT "_PromotionMembers_B_fkey" FOREIGN KEY ("B") REFERENCES "Promotion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_PromotionPlans" ADD CONSTRAINT "_PromotionPlans_A_fkey" FOREIGN KEY ("A") REFERENCES "Plan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_PromotionPlans" ADD CONSTRAINT "_PromotionPlans_B_fkey" FOREIGN KEY ("B") REFERENCES "Promotion"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Los alumnos que ya estaban suspendidos quedan con una baja abierta, así al
-- reactivarlos se cierra y los informes los cuentan.
INSERT INTO "MemberLeave" ("id", "gymId", "memberId", "startedAt", "reason")
SELECT 'lv_' || "id", "gymId", "id", "updatedAt", 'Sin motivo registrado'
FROM "Member" WHERE "suspended" = true;
