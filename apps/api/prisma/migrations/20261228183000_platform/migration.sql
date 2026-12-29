CREATE TABLE "PlatformAccess" ("id" TEXT PRIMARY KEY, "scope" TEXT NOT NULL, "expires" TIMESTAMP(3) NOT NULL);
CREATE INDEX "PlatformAccess_expires_idx" ON "PlatformAccess"("expires");
CREATE TABLE "LoginPoint" ("id" TEXT PRIMARY KEY, "userId" TEXT NOT NULL,"region" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX "LoginPoint_createdAt_idx" ON "LoginPoint"("createdAt");
CREATE TABLE "PushDevice" ("endpoint" TEXT PRIMARY KEY,"userId" TEXT NOT NULL);
CREATE INDEX "PushDevice_userId_idx" ON "PushDevice"("userId");
