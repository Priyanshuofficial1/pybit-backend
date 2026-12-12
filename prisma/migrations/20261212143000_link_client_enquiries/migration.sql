ALTER TABLE "Enquiry" ADD COLUMN "clientId" TEXT;
ALTER TABLE "Enquiry" ADD CONSTRAINT "Enquiry_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Enquiry_clientId_idx" ON "Enquiry"("clientId");
