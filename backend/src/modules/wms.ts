import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { ok, asyncHandler, ApiError } from "../lib/http.js";
import { audit } from "../lib/audit.js";

const router = Router();

// ── Bin master ──
router.get(
  "/bins",
  asyncHandler(async (req, res) => {
    const warehouseId = req.query.warehouseId as string | undefined;
    const rows = await prisma.bin.findMany({
      where: { warehouseId: warehouseId || undefined },
      include: { warehouse: true, stock: { include: { product: true } } },
      orderBy: { code: "asc" },
    });
    ok(res, rows);
  }),
);

const binSchema = z.object({
  warehouseId: z.string().min(1),
  code: z.string().min(1),
  zone: z.string().optional(),
  rack: z.string().optional(),
});
router.post(
  "/bins",
  asyncHandler(async (req, res) => {
    const data = binSchema.parse(req.body);
    const row = await prisma.bin.create({ data });
    await audit({ userId: req.user?.sub, action: "CREATE", entity: "Bin", entityId: row.id, after: row, ip: req.ip });
    res.status(201);
    ok(res, row);
  }),
);

/**
 * Putaway: tempatkan qty produk ke sebuah bin. Tidak boleh melebihi stok gudang
 * yang belum dialokasikan ke bin (stok total gudang − Σ stok di semua bin).
 */
const putawaySchema = z.object({ binId: z.string().min(1), productId: z.string().min(1), qty: z.coerce.number().positive() });
router.post(
  "/putaway",
  asyncHandler(async (req, res) => {
    const input = putawaySchema.parse(req.body);
    const result = await prisma.$transaction(async (tx) => {
      const bin = await tx.bin.findUnique({ where: { id: input.binId } });
      if (!bin) throw ApiError.notFound("Bin tidak ditemukan");

      const balance = await tx.stockBalance.findUnique({
        where: { productId_warehouseId: { productId: input.productId, warehouseId: bin.warehouseId } },
      });
      const warehouseQty = balance ? Number(balance.qty) : 0;

      // total sudah dialokasikan ke bin di gudang ini
      const binsInWh = await tx.bin.findMany({ where: { warehouseId: bin.warehouseId }, select: { id: true } });
      const allocated = await tx.binStock.aggregate({
        where: { productId: input.productId, binId: { in: binsInWh.map((b) => b.id) } },
        _sum: { qty: true },
      });
      const unallocated = warehouseQty - Number(allocated._sum.qty ?? 0);
      if (input.qty > unallocated + 0.0001) {
        throw ApiError.badRequest(`Qty melebihi stok belum dialokasikan (tersedia ${unallocated})`);
      }

      const bs = await tx.binStock.upsert({
        where: { binId_productId: { binId: input.binId, productId: input.productId } },
        create: { binId: input.binId, productId: input.productId, qty: input.qty },
        update: { qty: { increment: input.qty } },
        include: { product: true, bin: true },
      });
      return bs;
    });
    await audit({ userId: req.user?.sub, action: "PUTAWAY", entity: "BinStock", entityId: result.id, after: result, ip: req.ip });
    ok(res, result);
  }),
);

// ── Lokasi produk (panduan picking) — bin mana saja yang menyimpan produk ──
router.get(
  "/locate",
  asyncHandler(async (req, res) => {
    const productId = z.string().min(1).parse(req.query.productId);
    const rows = await prisma.binStock.findMany({
      where: { productId, qty: { gt: 0 } },
      include: { bin: { include: { warehouse: true } } },
      orderBy: { qty: "desc" },
    });
    ok(res, rows);
  }),
);

export default router;
