-- due day announced with a month's charge, used when the month closes
ALTER TABLE "FiscalPeriod" ADD COLUMN "dueDay" INTEGER;

-- signed-out sessions (logout revokes the token, not only the cookie)
CREATE TABLE "RevokedSession" (
    "jti" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RevokedSession_pkey" PRIMARY KEY ("jti")
);

CREATE INDEX "RevokedSession_expiresAt_idx" ON "RevokedSession"("expiresAt");

-- per-address rate limit on sign-in code requests
ALTER TABLE "OtpCode" ADD COLUMN "ip" TEXT;
CREATE INDEX "OtpCode_ip_createdAt_idx" ON "OtpCode"("ip", "createdAt");
