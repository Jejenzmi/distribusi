-- CreateEnum
CREATE TYPE "TaxDirection" AS ENUM ('OUTPUT', 'INPUT');

-- AlterTable
ALTER TABLE "Customer" ADD COLUMN     "npwp" TEXT;

-- AlterTable
ALTER TABLE "Vendor" ADD COLUMN     "npwp" TEXT;

-- CreateTable
CREATE TABLE "TaxInvoice" (
    "id" TEXT NOT NULL,
    "nsfp" TEXT NOT NULL,
    "direction" "TaxDirection" NOT NULL,
    "invoiceId" TEXT,
    "billId" TEXT,
    "partnerName" TEXT NOT NULL,
    "partnerNpwp" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dpp" DECIMAL(18,2) NOT NULL,
    "ppn" DECIMAL(18,2) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ISSUED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TaxInvoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanyProfile" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "npwp" TEXT NOT NULL,
    "address" TEXT,

    CONSTRAINT "CompanyProfile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TaxInvoice_nsfp_key" ON "TaxInvoice"("nsfp");

-- CreateIndex
CREATE UNIQUE INDEX "TaxInvoice_invoiceId_key" ON "TaxInvoice"("invoiceId");

-- CreateIndex
CREATE UNIQUE INDEX "TaxInvoice_billId_key" ON "TaxInvoice"("billId");

-- CreateIndex
CREATE INDEX "TaxInvoice_direction_date_idx" ON "TaxInvoice"("direction", "date");

-- AddForeignKey
ALTER TABLE "TaxInvoice" ADD CONSTRAINT "TaxInvoice_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaxInvoice" ADD CONSTRAINT "TaxInvoice_billId_fkey" FOREIGN KEY ("billId") REFERENCES "Bill"("id") ON DELETE SET NULL ON UPDATE CASCADE;
