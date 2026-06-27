-- AlterTable
ALTER TABLE "CostLayer" ADD COLUMN     "batchNo" TEXT,
ADD COLUMN     "expiryDate" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "trackExpiry" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "PurchaseOrderItem" ADD COLUMN     "batchNo" TEXT,
ADD COLUMN     "expiryDate" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "CostLayer_expiryDate_idx" ON "CostLayer"("expiryDate");
