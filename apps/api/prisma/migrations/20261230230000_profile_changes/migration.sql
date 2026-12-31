CREATE TABLE "ProfileChange" (
 "id" TEXT PRIMARY KEY, "buildingId" TEXT NOT NULL REFERENCES "Building"("id"),
 "userId" TEXT NOT NULL REFERENCES "User"("id"), "memberId" TEXT NOT NULL, "unitId" TEXT,
 "kind" TEXT NOT NULL CHECK ("kind" IN ('NAME','PHONE','ROLE')),
 "previous" TEXT NOT NULL, "proposed" TEXT NOT NULL, "status" TEXT NOT NULL,
 "reviewer" TEXT, "note" TEXT NOT NULL DEFAULT '', "proof" TEXT, "expires" TIMESTAMP(3),
 "attempts" INTEGER NOT NULL DEFAULT 0, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "ProfileChange_buildingId_status_createdAt_idx" ON "ProfileChange" ("buildingId","status","createdAt");
CREATE INDEX "ProfileChange_userId_createdAt_idx" ON "ProfileChange" ("userId","createdAt");
CREATE UNIQUE INDEX one_change ON "ProfileChange" ("userId","kind",(CASE WHEN "kind"='ROLE' THEN "memberId" ELSE '' END)) WHERE "status" IN ('OPEN','VERIFY');
