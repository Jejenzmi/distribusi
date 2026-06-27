-- AlterTable
ALTER TABLE "Customer" ADD COLUMN     "paymentTermDays" INTEGER NOT NULL DEFAULT 30;

-- AlterTable
ALTER TABLE "SalesOrder" ADD COLUMN     "discount" DECIMAL(18,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Vendor" ADD COLUMN     "paymentTermDays" INTEGER NOT NULL DEFAULT 30;
