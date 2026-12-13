
-- CreateEnum
CREATE TYPE "PermitStatus" AS ENUM ('REQUESTED', 'APPROVED', 'REJECTED', 'CANCELED', 'DONE');

-- CreateTable
CREATE TABLE "RenovationPermit" (
    "id" TEXT NOT NULL,
    "buildingId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "scope" TEXT[],
    "description" TEXT NOT NULL,
    "contractor" TEXT,
    "contractorPhone" TEXT,
    "crew" INTEGER,
    "startsOn" TIMESTAMP(3) NOT NULL,
    "endsOn" TIMESTAMP(3) NOT NULL,
    "hoursFrom" TEXT NOT NULL,
    "hoursTo" TEXT NOT NULL,
    "status" "PermitStatus" NOT NULL DEFAULT 'REQUESTED',
    "conditions" TEXT,
    "reason" TEXT,
    "requestedById" TEXT NOT NULL,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "doneAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RenovationPermit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RenovationPermit_buildingId_status_idx" ON "RenovationPermit"("buildingId", "status");

-- CreateIndex
CREATE INDEX "RenovationPermit_unitId_idx" ON "RenovationPermit"("unitId");

-- CreateIndex
CREATE UNIQUE INDEX "RenovationPermit_buildingId_number_key" ON "RenovationPermit"("buildingId", "number");

-- AddForeignKey
ALTER TABLE "RenovationPermit" ADD CONSTRAINT "RenovationPermit_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "Building"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RenovationPermit" ADD CONSTRAINT "RenovationPermit_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RenovationPermit" ADD CONSTRAINT "RenovationPermit_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RenovationPermit" ADD CONSTRAINT "RenovationPermit_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

