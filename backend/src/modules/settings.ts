import { Router } from "express";
import { z } from "zod";
import { ok, asyncHandler } from "../lib/http.js";
import { prisma } from "../lib/prisma.js";
import { authenticate, requirePermission } from "../middleware/auth.js";
import { getSettings, invalidateSettings } from "../lib/settings.js";
import { audit } from "../lib/audit.js";

const router = Router();
router.use(authenticate);

// Semua role boleh membaca (dipakai header dokumen, dll)
router.get("/", asyncHandler(async (_req, res) => {
  ok(res, await getSettings());
}));

const schema = z.object({
  companyName: z.string().min(1),
  npwp: z.string().default(""),
  address: z.string().default(""),
  city: z.string().default(""),
  province: z.string().default(""),
  postalCode: z.string().default(""),
  provinceCode: z.string().nullable().optional(),
  regencyCode: z.string().nullable().optional(),
  districtCode: z.string().nullable().optional(),
  villageCode: z.string().nullable().optional(),
  phone: z.string().default(""),
  email: z.string().default(""),
  website: z.string().default(""),
  director: z.string().default(""),
  businessField: z.string().default(""),
  ppnRate: z.coerce.number().min(0).max(1), // 0.11 = 11%
  inventoryMethod: z.enum(["FIFO", "LIFO", "AVERAGE"]).default("AVERAGE"),
  visitRadiusMeters: z.coerce.number().int().min(10).max(5000).default(100),
  fiscalYearStartMonth: z.coerce.number().int().min(1).max(12).default(1),
  bookOpenDay: z.coerce.number().int().min(1).max(28).default(1),
  bookCloseDay: z.coerce.number().int().min(0).max(28).default(0),
  sopText: z.string().default(""),
});

// Hanya admin yang boleh mengubah pengaturan
router.put("/", requirePermission("admin.settings.write"), asyncHandler(async (req, res) => {
  const input = schema.parse(req.body);
  const before = await getSettings();
  const row = await prisma.appSetting.upsert({
    where: { id: "singleton" },
    create: { id: "singleton", ...input },
    update: input,
  });
  invalidateSettings();
  await audit({ userId: req.user?.sub, action: "UPDATE", entity: "AppSetting", entityId: "singleton", before, after: row, ip: req.ip });
  ok(res, row);
}));

export default router;
