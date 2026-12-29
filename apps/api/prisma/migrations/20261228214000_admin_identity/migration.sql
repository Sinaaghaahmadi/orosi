CREATE TABLE "PlatformCredential" ("id" INTEGER PRIMARY KEY CHECK ("id"=1), "username" TEXT NOT NULL, "digest" TEXT NOT NULL, "changedAt" TIMESTAMP(3) NOT NULL);
