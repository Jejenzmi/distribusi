-- CreateTable
CREATE TABLE "CostLayer" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "productId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "unitCost" DECIMAL(18,2) NOT NULL,
    "qtyRemaining" DECIMAL(18,4) NOT NULL,
    "refType" TEXT,
    "refId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CostLayer_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CostLayer_productId_warehouseId_seq_idx" ON "CostLayer"("productId", "warehouseId", "seq");
