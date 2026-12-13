CREATE TYPE "CancellationRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
CREATE TABLE "ProjectCancellationRequest" ("id" TEXT NOT NULL, "reason" TEXT NOT NULL, "status" "CancellationRequestStatus" NOT NULL DEFAULT 'PENDING', "adminNote" TEXT, "projectId" TEXT NOT NULL, "clientId" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL, "reviewedAt" TIMESTAMP(3), CONSTRAINT "ProjectCancellationRequest_pkey" PRIMARY KEY ("id"));
CREATE INDEX "ProjectCancellationRequest_status_createdAt_idx" ON "ProjectCancellationRequest"("status", "createdAt");
CREATE INDEX "ProjectCancellationRequest_projectId_createdAt_idx" ON "ProjectCancellationRequest"("projectId", "createdAt");
CREATE INDEX "ProjectCancellationRequest_clientId_idx" ON "ProjectCancellationRequest"("clientId");
ALTER TABLE "ProjectCancellationRequest" ADD CONSTRAINT "ProjectCancellationRequest_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProjectCancellationRequest" ADD CONSTRAINT "ProjectCancellationRequest_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProjectCancellationRequest" ENABLE ROW LEVEL SECURITY;
