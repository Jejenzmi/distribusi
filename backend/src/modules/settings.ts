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
  phone: z.string().default(""),
  email: z.string().default(""),
  ppnRate: z.coerce.number().min(0).max(1), // 0.11 = 11%
  inventoryMethod: z.enum(["FIFO", "LIFO", "AVERAGE"]).default("AVERAGE"),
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
