import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { ok, asyncHandler } from "../lib/http.js";
import { moveStock } from "../services/inventory.js";
import { audit } from "../lib/audit.js";

const router = Router();

// Stock balances (optionally filtered by warehouse), with product info.
router.get(
  "/stock",
  asyncHandler(async (req, res) => {
    const warehouseId = req.query.warehouseId as string | undefined;
    const lowOnly = req.query.low === "1";
    const rows = await prisma.stockBalance.findMany({
      where: { warehouseId: warehouseId || undefined },
      include: { product: { include: { uom: true } }, warehouse: true },
      orderBy: { product: { name: "asc" } },
    });
    const data = rows
      .map((r) => ({
        ...r,
        low: Number(r.qty) <= Number(r.product.minStock) && Number(r.product.minStock) > 0,
      }))
      .filter((r) => (lowOnly ? r.low : true));
    ok(res, data);
  }),
);

// Stock movement / kartu stok.
router.get(
  "/movements",
  asyncHandler(async (req, res) => {
    const { productId, warehouseId } = req.query as Record<string, string>;
    const rows = await prisma.stockMovement.findMany({
      where: { productId: productId || undefined, warehouseId: warehouseId || undefined },
      include: { product: true, warehouse: true },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    ok(res, rows);
  }),
);

// Manual stock adjustment.
const adjustSchema = z.object({
  productId: z.string().min(1),
  warehouseId: z.string().min(1),
  qty: z.coerce.number(), // signed
  note: z.string().optional(),
});

router.post(
  "/adjust",
  asyncHandler(async (req, res) => {
    const input = adjustSchema.parse(req.body);
    const after = await prisma.$transaction((tx) =>
      moveStock(tx, { ...input, type: "ADJUST", refType: "ADJUST", allowNegative: false }),
    );
    await audit({ userId: req.user?.sub, action: "ADJUST", entity: "StockBalance", entityId: input.productId, after: { qty: after }, ip: req.ip });
    ok(res, { balanceAfter: after });
  }),
);

export default router;
