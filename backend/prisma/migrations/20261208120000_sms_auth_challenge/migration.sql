CREATE TABLE "SmsAuthChallenge" (
    "id" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "codeExpiresAt" TIMESTAMP(3) NOT NULL,
    "codeSentAt" TIMESTAMP(3),
    "providerMessageId" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "consumedAt" TIMESTAMP(3),
    "failedAt" TIMESTAMP(3),
    "ip" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SmsAuthChallenge_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "SmsAuthChallenge_phone_createdAt_idx" ON "SmsAuthChallenge"("phone", "createdAt");
CREATE INDEX "SmsAuthChallenge_ip_createdAt_idx" ON "SmsAuthChallenge"("ip", "createdAt");
CREATE INDEX "SmsAuthChallenge_codeExpiresAt_idx" ON "SmsAuthChallenge"("codeExpiresAt");
