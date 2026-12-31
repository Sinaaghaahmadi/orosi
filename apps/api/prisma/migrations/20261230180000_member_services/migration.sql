CREATE TABLE "ServiceLead" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "name" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "district" TEXT NOT NULL,
  "sector" TEXT NOT NULL,
  "count" INTEGER NOT NULL,
  "party" TEXT NOT NULL,
  "company" TEXT NOT NULL,
  "representative" TEXT NOT NULL,
  "nationalId" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "note" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "ServiceLead_status_createdAt_idx" ON "ServiceLead" ("status","createdAt");
CREATE INDEX "ServiceLead_phone_createdAt_idx" ON "ServiceLead" ("phone","createdAt");
CREATE TABLE "SupportCase" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "buildingId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "destination" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "SupportCase_buildingId_destination_updatedAt_idx" ON "SupportCase" ("buildingId","destination","updatedAt");
CREATE INDEX "SupportCase_userId_updatedAt_idx" ON "SupportCase" ("userId","updatedAt");
CREATE TABLE "SupportLine" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "ticketId" TEXT NOT NULL,
  "actor" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "SupportLine_ticketId_createdAt_idx" ON "SupportLine" ("ticketId","createdAt");
CREATE TABLE "TrialOrder" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "buildingId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "unitId" TEXT NOT NULL,
  "clientKey" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "amount" BIGINT NOT NULL,
  "reward" BIGINT NOT NULL,
  "spent" BIGINT NOT NULL,
  "status" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "TrialOrder_userId_clientKey_key" ON "TrialOrder" ("userId","clientKey");
CREATE INDEX "TrialOrder_buildingId_userId_createdAt_idx" ON "TrialOrder" ("buildingId","userId","createdAt");
CREATE TABLE "UnitParty" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "buildingId" TEXT NOT NULL,
  "unitId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "sector" TEXT NOT NULL,
  "party" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "nationalId" TEXT NOT NULL,
  "representative" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "UnitParty_unitId_userId_key" ON "UnitParty" ("unitId","userId");
CREATE TABLE "DispatchLog" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "buildingId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "template" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "DispatchLog_buildingId_userId_createdAt_idx" ON "DispatchLog" ("buildingId","userId","createdAt");
ALTER TABLE "TrialOrder" ADD CONSTRAINT trial_values CHECK ("amount">0 AND "reward">=0 AND "spent">=0 AND "spent"<="amount" AND "status" IN ('PENDING','SUCCESS','FAILED','CANCELLED') AND "kind" IN ('TOPUP','EARLY','PAY'));
ALTER TABLE "SupportLine" ADD CONSTRAINT ticket_parent FOREIGN KEY ("ticketId") REFERENCES "SupportCase" ("id") ON DELETE RESTRICT;
ALTER TABLE "Building" ADD COLUMN "sector" TEXT CHECK ("sector" IN ('RESIDENTIAL','BUSINESS'));
