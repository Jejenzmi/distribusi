-- AlterTable
ALTER TABLE "Shipment" ADD COLUMN     "carrierName" TEXT,
ADD COLUMN     "carrierType" TEXT NOT NULL DEFAULT 'INTERNAL',
ADD COLUMN     "carrierVendorId" TEXT,
ADD COLUMN     "shippingCost" DECIMAL(18,2) NOT NULL DEFAULT 0,
ADD COLUMN     "trackingNo" TEXT;
