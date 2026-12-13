
-- CreateEnum
CREATE TYPE "ContractKind" AS ENUM ('SERVICE', 'INSURANCE', 'LICENSE');

-- CreateTable
CREATE TABLE "Contract" (
    "id" TEXT NOT NULL,
    "buildingId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "kind" "ContractKind" NOT NULL,
    "category" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "vendor" TEXT,
    "vendorPhone" TEXT,
    "startsOn" TIMESTAMP(3),
    "endsOn" TIMESTAMP(3) NOT NULL,
    "amountRial" DECIMAL(24,0),
    "cycle" TEXT,
    "noticeDays" INTEGER NOT NULL DEFAULT 30,
    "note" TEXT,
    "docMime" TEXT,
    "doc" BYTEA,
    "docSha256" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),
    "endedReason" TEXT,
    "renewsId" TEXT,
    "warnedAt" TIMESTAMP(3),
    "lapsedAt" TIMESTAMP(3),

    CONSTRAINT "Contract_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Contract_renewsId_key" ON "Contract"("renewsId");

-- CreateIndex
CREATE INDEX "Contract_buildingId_endsOn_idx" ON "Contract"("buildingId", "endsOn");

-- CreateIndex
CREATE UNIQUE INDEX "Contract_buildingId_number_key" ON "Contract"("buildingId", "number");

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "Building"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_renewsId_fkey" FOREIGN KEY ("renewsId") REFERENCES "Contract"("id") ON DELETE SET NULL ON UPDATE CASCADE;

