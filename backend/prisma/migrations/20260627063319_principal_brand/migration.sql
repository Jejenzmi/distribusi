-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "brand" TEXT,
ADD COLUMN     "principalId" TEXT;

-- AlterTable
ALTER TABLE "Vendor" ADD COLUMN     "isPrincipal" BOOLEAN NOT NULL DEFAULT false;

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_principalId_fkey" FOREIGN KEY ("principalId") REFERENCES "Vendor"("id") ON DELETE SET NULL ON UPDATE CASCADE;
