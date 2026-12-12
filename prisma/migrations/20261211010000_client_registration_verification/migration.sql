-- Client credentials and email-verification state. Existing CRM clients remain invite-free and cannot sign in until they register.
CREATE TABLE "ClientAuth" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "verificationTokenHash" TEXT,
    "verificationExpiresAt" TIMESTAMP(3),
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ClientAuth_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ClientAuth_clientId_key" ON "ClientAuth"("clientId");
CREATE UNIQUE INDEX "ClientAuth_verificationTokenHash_key" ON "ClientAuth"("verificationTokenHash");
CREATE INDEX "ClientAuth_verificationExpiresAt_idx" ON "ClientAuth"("verificationExpiresAt");
ALTER TABLE "ClientAuth" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ClientAuth" ADD CONSTRAINT "ClientAuth_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;
