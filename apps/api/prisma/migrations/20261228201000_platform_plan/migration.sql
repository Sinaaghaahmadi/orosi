CREATE TABLE "PlatformPlan" ("buildingId" TEXT PRIMARY KEY REFERENCES "Building"("id"),"tier" TEXT NOT NULL,"state" TEXT NOT NULL,"until" TEXT,"revision" INTEGER NOT NULL DEFAULT 1);
