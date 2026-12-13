
-- CreateEnum
CREATE TYPE "KeyKind" AS ENUM ('HANDOFF', 'SPARE');

-- CreateEnum
CREATE TYPE "KeyStatus" AS ENUM ('EXPECTED', 'HELD', 'GIVEN', 'CANCELED');

-- CreateTable
CREATE TABLE "KeyDeposit" (
    "id" TEXT NOT NULL,
    "buildingId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "kind" "KeyKind" NOT NULL,
    "label" TEXT NOT NULL,
    "forName" TEXT,
    "forPhone" TEXT,
    "validUntil" TIMESTAMP(3),
    "code" TEXT NOT NULL,
    "slot" TEXT,
    "status" "KeyStatus" NOT NULL DEFAULT 'EXPECTED',
    "tries" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3),
    "givenAt" TIMESTAMP(3),
    "givenTo" TEXT,
    "override" TEXT,
    "handledById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KeyDeposit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "KeyDeposit_buildingId_status_idx" ON "KeyDeposit"("buildingId", "status");

-- CreateIndex
CREATE INDEX "KeyDeposit_unitId_status_idx" ON "KeyDeposit"("unitId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "KeyDeposit_buildingId_number_key" ON "KeyDeposit"("buildingId", "number");

-- AddForeignKey
ALTER TABLE "KeyDeposit" ADD CONSTRAINT "KeyDeposit_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "Building"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KeyDeposit" ADD CONSTRAINT "KeyDeposit_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KeyDeposit" ADD CONSTRAINT "KeyDeposit_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KeyDeposit" ADD CONSTRAINT "KeyDeposit_handledById_fkey" FOREIGN KEY ("handledById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

