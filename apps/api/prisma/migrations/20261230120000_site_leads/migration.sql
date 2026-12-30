CREATE TABLE "SiteLead" ("id" TEXT PRIMARY KEY, "phone" TEXT NOT NULL, "name" TEXT NOT NULL, "area" TEXT NOT NULL, "units" INTEGER NOT NULL CHECK ("units" BETWEEN 2 AND 10000), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "closed" BOOLEAN NOT NULL DEFAULT false);
CREATE INDEX "SiteLead_closed_createdAt_idx" ON "SiteLead" ("closed","createdAt");
CREATE UNIQUE INDEX "one_open_request" ON "SiteLead" ("phone","name") WHERE NOT "closed";
CREATE TABLE "LeadChallenge" ("id" TEXT PRIMARY KEY, "phone" TEXT NOT NULL, "network" TEXT NOT NULL, "digest" TEXT NOT NULL, "tries" INTEGER NOT NULL DEFAULT 0, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX "LeadChallenge_phone_createdAt_idx" ON "LeadChallenge" ("phone","createdAt");
CREATE INDEX "LeadChallenge_network_createdAt_idx" ON "LeadChallenge" ("network","createdAt");
