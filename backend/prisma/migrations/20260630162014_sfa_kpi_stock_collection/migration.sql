-- CreateTable
CREATE TABLE "VisitStockCheck" (
    "id" TEXT NOT NULL,
    "visitPlanId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "qty" DECIMAL(18,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VisitStockCheck_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SfaCollection" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "salesmanId" TEXT,
    "visitPlanId" TEXT,
    "amount" DECIMAL(18,2) NOT NULL,
    "method" TEXT NOT NULL DEFAULT 'CASH',
    "collectedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SfaCollection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkSession" (
    "id" TEXT NOT NULL,
    "salesmanId" TEXT NOT NULL,
    "workDate" TIMESTAMP(3) NOT NULL,
    "startAt" TIMESTAMP(3),
    "startLat" DOUBLE PRECISION,
    "startLng" DOUBLE PRECISION,
    "endAt" TIMESTAMP(3),
    "endLat" DOUBLE PRECISION,
    "endLng" DOUBLE PRECISION,
    "depositAmount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VisitStockCheck_visitPlanId_idx" ON "VisitStockCheck"("visitPlanId");

-- CreateIndex
CREATE INDEX "SfaCollection_salesmanId_createdAt_idx" ON "SfaCollection"("salesmanId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "WorkSession_salesmanId_workDate_key" ON "WorkSession"("salesmanId", "workDate");

-- AddForeignKey
ALTER TABLE "VisitStockCheck" ADD CONSTRAINT "VisitStockCheck_visitPlanId_fkey" FOREIGN KEY ("visitPlanId") REFERENCES "VisitPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VisitStockCheck" ADD CONSTRAINT "VisitStockCheck_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SfaCollection" ADD CONSTRAINT "SfaCollection_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkSession" ADD CONSTRAINT "WorkSession_salesmanId_fkey" FOREIGN KEY ("salesmanId") REFERENCES "Salesman"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
