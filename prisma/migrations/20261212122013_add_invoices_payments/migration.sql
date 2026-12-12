CREATE TYPE "InvoiceStatus" AS ENUM ('DRAFT', 'ISSUED', 'PAID', 'VOID');
CREATE TYPE "InvoicePaymentStatus" AS ENUM ('CREATED', 'PAID', 'FAILED');
CREATE TYPE "InvoicePaymentKind" AS ENUM ('FULL', 'ADVANCE', 'BALANCE');

CREATE TABLE "Invoice" (
  "id" TEXT NOT NULL,
  "invoiceNumber" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "totalAmount" DECIMAL(12,2) NOT NULL,
  "advanceAmount" DECIMAL(12,2),
  "currency" TEXT NOT NULL DEFAULT 'INR',
  "status" "InvoiceStatus" NOT NULL DEFAULT 'DRAFT',
  "dueDate" TIMESTAMP(3),
  "clientId" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "InvoicePayment" (
  "id" TEXT NOT NULL,
  "invoiceId" TEXT NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL,
  "kind" "InvoicePaymentKind" NOT NULL,
  "status" "InvoicePaymentStatus" NOT NULL DEFAULT 'CREATED',
  "razorpayOrderId" TEXT,
  "razorpayPaymentId" TEXT,
  "paidAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "InvoicePayment_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Invoice_invoiceNumber_key" ON "Invoice"("invoiceNumber");
CREATE INDEX "Invoice_clientId_status_createdAt_idx" ON "Invoice"("clientId", "status", "createdAt");
CREATE INDEX "Invoice_projectId_idx" ON "Invoice"("projectId");
CREATE UNIQUE INDEX "InvoicePayment_razorpayOrderId_key" ON "InvoicePayment"("razorpayOrderId");
CREATE UNIQUE INDEX "InvoicePayment_razorpayPaymentId_key" ON "InvoicePayment"("razorpayPaymentId");
CREATE INDEX "InvoicePayment_invoiceId_status_idx" ON "InvoicePayment"("invoiceId", "status");
ALTER TABLE "Invoice" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "InvoicePayment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InvoicePayment" ADD CONSTRAINT "InvoicePayment_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
