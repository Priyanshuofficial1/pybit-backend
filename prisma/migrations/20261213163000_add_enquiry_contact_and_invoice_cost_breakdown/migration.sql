ALTER TABLE "Enquiry" ADD COLUMN "phone" TEXT, ADD COLUMN "budgetRange" TEXT, ADD COLUMN "timeline" TEXT;
ALTER TABLE "Invoice" ADD COLUMN "developmentFee" DECIMAL(12,2), ADD COLUMN "domainCost" DECIMAL(12,2), ADD COLUMN "hostingCost" DECIMAL(12,2), ADD COLUMN "thirdPartyCost" DECIMAL(12,2), ADD COLUMN "maintenanceCost" DECIMAL(12,2);
