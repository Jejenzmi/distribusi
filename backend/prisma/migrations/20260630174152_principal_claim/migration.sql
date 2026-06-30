-- CreateTable
CREATE TABLE "PrincipalClaim" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "principalId" TEXT NOT NULL,
    "warehouseId" TEXT,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "settleMethod" TEXT,
    "amount" DECIMAL(18,2) NOT NULL,
    "note" TEXT,
    "settledAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PrincipalClaim_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrincipalClaimItem" (
    "id" TEXT NOT NULL,
    "claimId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "qty" DECIMAL(18,2) NOT NULL,
    "unitCost" DECIMAL(18,2) NOT NULL,
    "subtotal" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "PrincipalClaimItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PrincipalClaim_number_key" ON "PrincipalClaim"("number");

-- CreateIndex
CREATE INDEX "PrincipalClaim_principalId_status_idx" ON "PrincipalClaim"("principalId", "status");

-- AddForeignKey
ALTER TABLE "PrincipalClaim" ADD CONSTRAINT "PrincipalClaim_principalId_fkey" FOREIGN KEY ("principalId") REFERENCES "Vendor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrincipalClaim" ADD CONSTRAINT "PrincipalClaim_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrincipalClaimItem" ADD CONSTRAINT "PrincipalClaimItem_claimId_fkey" FOREIGN KEY ("claimId") REFERENCES "PrincipalClaim"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrincipalClaimItem" ADD CONSTRAINT "PrincipalClaimItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
