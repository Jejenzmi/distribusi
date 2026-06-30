-- CreateTable
CREATE TABLE "Promo" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "buyProductId" TEXT NOT NULL,
    "minQty" DECIMAL(18,2) NOT NULL,
    "bonusProductId" TEXT NOT NULL,
    "bonusQty" DECIMAL(18,2) NOT NULL,
    "channel" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "startDate" TIMESTAMP(3),
    "endDate" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Promo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Promo_buyProductId_active_idx" ON "Promo"("buyProductId", "active");

-- AddForeignKey
ALTER TABLE "Promo" ADD CONSTRAINT "Promo_buyProductId_fkey" FOREIGN KEY ("buyProductId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Promo" ADD CONSTRAINT "Promo_bonusProductId_fkey" FOREIGN KEY ("bonusProductId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
