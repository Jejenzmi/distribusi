-- AlterTable
ALTER TABLE "Customer" ADD COLUMN     "districtCode" TEXT,
ADD COLUMN     "provinceCode" TEXT,
ADD COLUMN     "regencyCode" TEXT,
ADD COLUMN     "villageCode" TEXT;

-- AlterTable
ALTER TABLE "Shipment" ADD COLUMN     "freightPaid" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "freightPaidAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Vendor" ADD COLUMN     "districtCode" TEXT,
ADD COLUMN     "isTransporter" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "provinceCode" TEXT,
ADD COLUMN     "regencyCode" TEXT,
ADD COLUMN     "villageCode" TEXT;

-- CreateTable
CREATE TABLE "Region" (
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "level" INTEGER NOT NULL,
    "parentCode" TEXT,

    CONSTRAINT "Region_pkey" PRIMARY KEY ("code")
);

-- CreateIndex
CREATE INDEX "Region_level_parentCode_idx" ON "Region"("level", "parentCode");
