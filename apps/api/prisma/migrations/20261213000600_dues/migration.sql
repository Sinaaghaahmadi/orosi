-- CreateEnum
CREATE TYPE "PaymentSource" AS ENUM ('STAFF', 'RESIDENT');

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "paidOn" TIMESTAMP(3),
ADD COLUMN     "receipt" BYTEA,
ADD COLUMN     "receiptMime" TEXT,
ADD COLUMN     "receiptSha256" TEXT,
ADD COLUMN     "source" "PaymentSource" NOT NULL DEFAULT 'STAFF';

-- CreateTable
CREATE TABLE "Clearance" (
    "id" TEXT NOT NULL,
    "buildingId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "code" TEXT NOT NULL,
    "balanceRial" DECIMAL(24,0) NOT NULL,
    "ledgerHash" TEXT,
    "purpose" TEXT,
    "issuedToId" TEXT NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "validUntil" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Clearance_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Clearance_code_key" ON "Clearance"("code");

-- CreateIndex
CREATE INDEX "Clearance_unitId_issuedAt_idx" ON "Clearance"("unitId", "issuedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Clearance_buildingId_number_key" ON "Clearance"("buildingId", "number");

-- AddForeignKey
ALTER TABLE "Clearance" ADD CONSTRAINT "Clearance_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "Building"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Clearance" ADD CONSTRAINT "Clearance_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Clearance" ADD CONSTRAINT "Clearance_issuedToId_fkey" FOREIGN KEY ("issuedToId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- A certificate, once issued, is never edited or removed.
CREATE TRIGGER clearance_append_only BEFORE UPDATE OR DELETE ON "Clearance"
  FOR EACH ROW EXECUTE FUNCTION orosi_forbid_change();
