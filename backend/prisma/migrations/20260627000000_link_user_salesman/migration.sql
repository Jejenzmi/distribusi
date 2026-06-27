-- AlterTable: link User to Salesman (one login per salesman)
ALTER TABLE "User" ADD COLUMN "salesmanId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "User_salesmanId_key" ON "User"("salesmanId");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_salesmanId_fkey" FOREIGN KEY ("salesmanId") REFERENCES "Salesman"("id") ON DELETE SET NULL ON UPDATE CASCADE;
