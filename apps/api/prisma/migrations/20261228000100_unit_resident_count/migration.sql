ALTER TABLE "Unit" ADD COLUMN "residentCount" INTEGER;

ALTER TABLE "Unit"
ADD CONSTRAINT "Unit_residentCount_check"
CHECK ("residentCount" IS NULL OR ("residentCount" >= 0 AND "residentCount" <= 1000));
