-- AlterTable
ALTER TABLE "AppSetting" ADD COLUMN     "districtCode" TEXT,
ADD COLUMN     "provinceCode" TEXT,
ADD COLUMN     "regencyCode" TEXT,
ADD COLUMN     "villageCode" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "address" TEXT,
ADD COLUMN     "phone" TEXT,
ADD COLUMN     "photoUrl" TEXT,
ADD COLUMN     "position" TEXT;
